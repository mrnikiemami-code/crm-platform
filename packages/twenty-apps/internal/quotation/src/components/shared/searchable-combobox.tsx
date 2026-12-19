import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';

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

type Props = {
  label:string; value:string; selectedLabel?:string; placeholder?:string; disabled?:boolean;
  loadPage:ComboboxLoader; onChange:(option:ComboboxOption)=>void;
  isOptionDisabled?:(option:ComboboxOption)=>boolean;
  fixedOptions?:readonly ComboboxOption[];
};
export const SearchableCombobox = ({label,value,selectedLabel,placeholder='انتخاب یا جست‌وجو…',disabled=false,loadPage,onChange,isOptionDisabled,fixedOptions=[]}:Props) => {
  const id=useId();
  const root=useRef<HTMLDivElement|null>(null);
  const input=useRef<HTMLInputElement|null>(null);
  const list=useRef<HTMLDivElement|null>(null);
  const loader=useRef(loadPage);loader.current=loadPage;
  const fixed=useRef(fixedOptions);fixed.current=fixedOptions;
  const generation=useRef(0);
  const inFlight=useRef(false);
  const next=useRef<number|null>(null);
  const queryRef=useRef('');
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [options,setOptions]=useState<ComboboxOption[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [active,setActive]=useState(-1);
  const [hasMore,setHasMore]=useState(false);
  const [position,setPosition]=useState<CSSProperties>({});
  const available=(option:ComboboxOption)=>!option.disabled&&!isOptionDisabled?.(option);
  const invalidate=()=>{generation.current++;inFlight.current=false;next.current=null;};
  const close=()=>{invalidate();setOpen(false);setQuery('');setOptions([]);setLoading(false);setError(false);setHasMore(false);setActive(-1);};
  const place=()=>{
    const rect=input.current?.getBoundingClientRect();if(!rect)return;
    const below=window.innerHeight-rect.bottom-12, above=rect.top-12;
    const flip=below<220&&above>below;
    const height=Math.max(80,Math.min(264,flip?above:below));
    setPosition({position:'fixed',left:Math.max(8,rect.left),width:Math.min(rect.width,window.innerWidth-16),
      ...(flip?{bottom:window.innerHeight-rect.top+4}:{top:rect.bottom+4}),maxHeight:height,zIndex:10020});
  };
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
    const timer=setTimeout(()=>void fetchPage(0,token),query?COMBOBOX_DEBOUNCE_MS:0);
    return()=>{clearTimeout(timer);generation.current++;inFlight.current=false;};
  },[open,query,disabled]);
  useEffect(()=>{
    if(!open)return;
    place();
    const reposition=()=>place();
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))close();};
    document.addEventListener('pointerdown',outside,true);
    window.addEventListener('resize',reposition);
    window.addEventListener('scroll',reposition,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);};
  },[open]);
  useEffect(()=>{if(disabled&&open)close();},[disabled,open]);
  const more=()=>{if(next.current!==null&&!inFlight.current)void fetchPage(next.current,generation.current);};
  // If a filtered page has too few rows to scroll, continue automatically.
  useEffect(()=>{const element=list.current;if(open&&!loading&&!error&&hasMore&&element&&element.scrollHeight<=element.clientHeight+24)more();},[options,open,loading,error,hasMore]);
  const choose=(option:ComboboxOption)=>{if(!available(option))return;onChange(option);close();};
  const move=(step:number)=>{
    let index=active;
    do{index+=step;}while(index>=0&&index<options.length&&!available(options[index]));
    if(index>=0&&index<options.length){setActive(index);document.getElementById(id+'-'+index)?.scrollIntoView({block:'nearest'});}
    else if(step>0)more();
  };
  return <div ref={root} dir="rtl" style={{position:'relative',minWidth:0,width:'100%'}}>
    <div style={{position:'relative'}}>
      <input ref={input} role="combobox" aria-label={label} aria-expanded={open} aria-controls={open?id:undefined} aria-autocomplete="list"
        aria-activedescendant={open&&active>=0?id+'-'+active:undefined} disabled={disabled}
        value={open?query:selectedLabel??''} placeholder={open?'جست‌وجو…':placeholder}
        style={{boxSizing:'border-box',width:'100%',height:36,minWidth:0,padding:'0 10px 0 30px',font:'inherit',border:'1px solid var(--t-color-gray6)',borderRadius:5,background:'var(--t-color-gray1)',color:'var(--t-color-gray12)'}}
        onFocus={()=>{if(!open){setQuery('');setOpen(true);}}}
        onClick={()=>{if(!open){setQuery('');setOpen(true);}}}
        onBlur={event=>{if(event.relatedTarget instanceof Node&&!root.current?.contains(event.relatedTarget))close();}}
        onChange={event=>{invalidate();setOptions([]);setLoading(true);setActive(-1);setOpen(true);setQuery(event.target.value);}}
        onKeyDown={event=>{
          if(event.key==='Tab'){close();}
          else if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close();}
          else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!open){setOpen(true);setQuery('');}else move(event.key==='ArrowDown'?1:-1);}
          else if(event.key==='Enter'&&open){event.preventDefault();const option=options[active];if(option)choose(option);}
        }}/>
      <span aria-hidden="true" style={{position:'absolute',left:10,top:9,pointerEvents:'none'}}>⌄</span>
    </div>
    {open&&<div ref={list} id={id} role="listbox" aria-label={label} aria-busy={loading}
      style={{...position,overflowY:'auto',overscrollBehavior:'contain',boxSizing:'border-box',background:'var(--t-color-gray1)',border:'1px solid var(--t-color-gray6)',borderRadius:6,boxShadow:'0 6px 20px rgba(0,0,0,.16)'}}
      onScroll={()=>{const el=list.current;if(el&&el.scrollHeight-el.scrollTop-el.clientHeight<=48)more();}}>
      {options.map((option,index)=><button key={option.id} id={id+'-'+index} type="button" role="option" aria-selected={value===option.id} disabled={!available(option)} tabIndex={-1}
        onMouseDown={event=>event.preventDefault()} onClick={()=>choose(option)}
        style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,width:'100%',textAlign:'start',minHeight:34,padding:'6px 10px',border:0,color:'inherit',background:index===active||value===option.id?'var(--t-color-gray4)':'transparent',opacity:available(option)?1:.5,cursor:available(option)?'pointer':'default'}}>
        <span style={{overflowWrap:'anywhere'}}>{option.label}</span>{option.detail&&<bdi style={{fontSize:11,opacity:.7}}>{option.detail}</bdi>}
      </button>)}
      {loading&&<div role="status" style={{padding:8}}>در حال دریافت…</div>}
      {error&&<button type="button" onMouseDown={event=>event.preventDefault()} onClick={()=>void fetchPage(next.current??0,generation.current)}>تلاش مجدد</button>}
      {!loading&&!error&&!hasMore&&options.length===0&&<div style={{padding:8}}>موردی یافت نشد.</div>}
    </div>}
  </div>;
};
