import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { isScrolledToEnd, readScrollGeometry } from 'src/utils/read-scroll-geometry';

export type ComboboxOption = { id:string; label:string; detail?:string; disabled?:boolean };
export type ComboboxPage = { options:ComboboxOption[]; nextOffset:number|null };
export type ComboboxLoader = (search:string, offset:number) => Promise<ComboboxPage>;
export const COMBOBOX_PAGE_SIZE = 200;
export const COMBOBOX_DEBOUNCE_MS = 300;

// The same control supports finite enumerations and server-backed collections.
// Loading is driven by scroll position, not wheel events.
export const localComboboxLoader = (options:readonly ComboboxOption[]):ComboboxLoader =>
  async (search,offset) => {
    const needle=search.trim().toLocaleLowerCase();
    const matching=options.filter(option=>(option.label+' '+(option.detail??'')).toLocaleLowerCase().includes(needle));
    return {options:matching.slice(offset,offset+COMBOBOX_PAGE_SIZE),
      nextOffset:offset+COMBOBOX_PAGE_SIZE<matching.length?offset+COMBOBOX_PAGE_SIZE:null};
  };

const OpenComboboxContext = createContext<{id:string|null;setId:(id:string|null|((previous:string|null)=>string|null))=>void}|null>(null);
export const SearchableComboboxGroup = ({children}:{children:ReactNode}) => {
  const [id,setId]=useState<string|null>(null);
  return <OpenComboboxContext.Provider value={{id,setId}}>{children}</OpenComboboxContext.Provider>;
};

type Props = {
  label:string; value:string; selectedLabel?:string; placeholder?:string; disabled?:boolean;
  loadPage:ComboboxLoader; onChange:(option:ComboboxOption)=>void;
  isOptionDisabled?:(option:ComboboxOption)=>boolean;
  fixedOptions?:readonly ComboboxOption[];
};
export const SearchableCombobox = ({label,value,selectedLabel,placeholder='انتخاب یا جست‌وجو…',disabled=false,loadPage,onChange,isOptionDisabled,fixedOptions=[]}:Props) => {
  const id=useId();
  const group=useContext(OpenComboboxContext);
  const loader=useRef(loadPage);loader.current=loadPage;
  const fixed=useRef(fixedOptions);fixed.current=fixedOptions;
  const generation=useRef(0);
  const inFlight=useRef(false);
  const next=useRef<number|null>(null);
  const queryRef=useRef('');
  const [localOpen,setLocalOpen]=useState(false);
  const open=group?group.id===id:localOpen;
  const setOpen=(next:boolean)=>{if(group)group.setId(previous=>next?id:previous===id?null:previous);else setLocalOpen(next);};
  const [query,setQuery]=useState('');
  const [options,setOptions]=useState<ComboboxOption[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [active,setActive]=useState(-1);
  const [hasMore,setHasMore]=useState(false);
  const available=(option:ComboboxOption)=>!option.disabled&&!isOptionDisabled?.(option);
  const invalidate=()=>{generation.current++;inFlight.current=false;next.current=null;};
  const close=()=>{invalidate();setOpen(false);setQuery('');setOptions([]);setLoading(false);setError(false);setHasMore(false);setActive(-1);};
  const fetchPage=async (offset:number,token:number)=>{
    if(inFlight.current||generation.current!==token)return;
    inFlight.current=true;setLoading(true);setError(false);
    try {
      const page=await loader.current(queryRef.current,offset);
      if(generation.current!==token)return;
      if(!Array.isArray(page.options)||page.options.length>COMBOBOX_PAGE_SIZE||
        (page.nextOffset!==null&&(!Number.isSafeInteger(page.nextOffset)||page.nextOffset<=offset)))throw Error('Invalid page');
      setOptions(previous=>{const pinned = fixed.current.filter(option=>(option.label+' '+(option.detail??'')).toLocaleLowerCase().includes(queryRef.current.toLocaleLowerCase()));const unique=new Map((offset===0?pinned:previous).map(option=>[option.id,option]));for(const option of page.options)unique.set(option.id,option);return [...unique.values()];});
      next.current=page.nextOffset;setHasMore(page.nextOffset!==null);
    }catch{if(generation.current===token)setError(true);}
    finally{if(generation.current===token){inFlight.current=false;setLoading(false);}}
  };
  useEffect(()=>{
    if(!open||disabled)return;
    queryRef.current=query.trim();const token=++generation.current;
    inFlight.current=false;next.current=null;setOptions([]);setActive(-1);setError(false);setHasMore(false);setLoading(true);
    const timer=query?setTimeout(()=>void fetchPage(0,token),COMBOBOX_DEBOUNCE_MS):null;
    if(timer===null)void fetchPage(0,token);
    return()=>{if(timer!==null)clearTimeout(timer);generation.current++;inFlight.current=false;};
  },[open,query,disabled]);
  useEffect(()=>{if(disabled&&open)close();},[disabled,open]);
  const more=()=>{if(next.current!==null&&!inFlight.current)void fetchPage(next.current,generation.current);};
  const openPicker=()=>{if(disabled)return;setQuery('');setOptions([]);setActive(-1);setError(false);setHasMore(false);setLoading(true);setOpen(true);};
  const choose=(option:ComboboxOption)=>{if(!available(option))return;onChange(option);close();};
  const move=(step:number)=>{
    let index=active;
    do{index+=step;}while(index>=0&&index<options.length&&!available(options[index]));
    if(index>=0&&index<options.length){setActive(index);}
    else if(step>0)more();
  };
  // The host boundary owns geometry, focus, outside dismissal and real
  // scroll metrics. The worker never depends on a remote DOM ref or focus
  // event to open a picker. Local fallback still uses an anchored popup.
  return <div className="twenty-native-searchable-combobox" dir="rtl" style={{position:'relative',minWidth:0,width:'100%'}}>
    <button type="button" className="shared-combobox-trigger" role="combobox" aria-label={label} aria-expanded={open} aria-haspopup="listbox" aria-controls={open?id:undefined}
      disabled={disabled} onClick={()=>open?close():openPicker()}
      onKeyDown={event=>{if(!open&&(event.key==='ArrowDown'||event.key==='ArrowUp')){event.preventDefault();openPicker();}}}
      style={{boxSizing:'border-box',display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,textAlign:'start',width:'100%',height:36,minWidth:0,padding:'0 10px',font:'inherit',border:'1px solid var(--t-color-gray6)',borderRadius:5,background:'var(--t-color-gray1)',color:'var(--t-color-gray12)',cursor:disabled?'default':'pointer'}}>
      <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',minWidth:0}}>{selectedLabel||placeholder}</span>
      <span aria-hidden="true">⌄</span>
    </button>
    {open&&<div className="shared-combobox-popup" style={{position:'absolute',top:'calc(100% + 4px)',insetInlineStart:0,width:'100%',zIndex:10020,boxSizing:'border-box',background:'var(--t-color-gray1)',border:'1px solid var(--t-color-gray6)',borderRadius:6,boxShadow:'0 6px 20px rgba(0,0,0,.16)',display:'flex',flexDirection:'column',overflow:'hidden'}}>
      <div style={{padding:6,borderBottom:'1px solid var(--t-color-gray6)',flexShrink:0}}>
        <input className="shared-combobox-search" type="search" aria-label={'جست‌وجو '+label} placeholder="جست‌وجو…" value={query}
          style={{boxSizing:'border-box',width:'100%',height:32,padding:'0 8px',font:'inherit',border:'1px solid var(--t-color-gray6)',borderRadius:4,background:'var(--t-color-gray1)',color:'var(--t-color-gray12)'}}
          onChange={event=>{invalidate();setOptions([]);setLoading(true);setActive(-1);setQuery(event.target.value);}}
          onKeyDown={event=>{
            if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
            else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();move(event.key==='ArrowDown'?1:-1);}
            else if(event.key==='Enter'){event.preventDefault();const option=options[active];if(option)choose(option);}
          }}/>
      </div>
      <div className="shared-combobox-list" id={id} role="listbox" aria-label={label} aria-busy={loading}
        style={{maxHeight:240,minHeight:0,overflowY:'auto',overscrollBehavior:'contain'}}
        onScroll={event=>{if(isScrolledToEnd(readScrollGeometry(event),48))more();}}>
        {options.map((option,index)=><button key={option.id} id={id+'-'+index} type="button" role="option" aria-selected={value===option.id} disabled={!available(option)} tabIndex={-1}
          onClick={()=>choose(option)}
          style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,width:'100%',textAlign:'start',minHeight:34,padding:'6px 10px',border:0,color:'inherit',background:index===active||value===option.id?'var(--t-color-gray4)':'transparent',opacity:available(option)?1:.5,cursor:available(option)?'pointer':'default'}}>
          <span style={{overflowWrap:'anywhere'}}>{option.label}</span>{option.detail&&<bdi style={{fontSize:11,opacity:.7}}>{option.detail}</bdi>}
        </button>)}
        {loading&&<div role="status" style={{padding:8}}>در حال دریافت…</div>}
        {error&&<button type="button" onClick={()=>void fetchPage(next.current??0,generation.current)}>تلاش مجدد</button>}
        {!loading&&!error&&!hasMore&&options.length===0&&<div style={{padding:8}}>موردی یافت نشد.</div>}
      </div>
      <button type="button" className="shared-combobox-more" style={{display:'none'}} tabIndex={-1} aria-hidden="true" disabled={!hasMore||loading||error} onClick={more}/>
      <button type="button" className="shared-combobox-dismiss" style={{display:'none'}} tabIndex={-1} aria-hidden="true" onClick={close}/>
    </div>}
  </div>;
};
