import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode } from 'react';

type Props = { children?: ReactNode; style?: CSSProperties };

// Front Components run in a guest worker. DOM refs and document listeners
// there cannot measure the host or observe native scrollbar events. Keep the
// bridge presentation-only: the guest owns options, paging and all mutations.
export const NativeSearchableComboboxBoundary = forwardRef<HTMLDivElement, Props>(({children,style},forwardedRef)=>{
  const root=useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef,()=>root.current!,[]);
  useEffect(()=>{
    const element=root.current;
    const doc=element?.ownerDocument;
    const win=doc?.defaultView;
    if(!element||!doc||!win)return;
    const trigger=()=>element.querySelector<HTMLButtonElement>('.shared-combobox-trigger');
    const popup=()=>element.querySelector<HTMLElement>('.shared-combobox-popup');
    const list=()=>element.querySelector<HTMLElement>('.shared-combobox-list');
    const search=()=>element.querySelector<HTMLInputElement>('.shared-combobox-search');
    let lastPopup:HTMLElement|null=null;
    let frame=0;
    let morePending=false;
    let disposed=false;
    const signal=(selector:string)=>element.querySelector<HTMLButtonElement>(selector);
    const dismiss=()=>{
      const button=signal('.shared-combobox-dismiss');
      if(button&&!button.disabled)button.click();
    };
    const position=()=>{
      const panel=popup(), anchor=trigger(), scrollList=list();
      if(!panel||!anchor||!scrollList)return;
      const rect=anchor.getBoundingClientRect();
      const below=win.innerHeight-rect.bottom-12;
      const above=rect.top-12;
      const flip=below<300&&above>below;
      const available=Math.max(80,Math.min(300,flip?above:below));
      const width=Math.min(rect.width,win.innerWidth-16);
      // A CSS containment/transform ancestor can make fixed coordinates
      // relative to itself instead of the viewport. Measure the actual origin
      // in the same layout pass rather than assuming a viewport containing block.
      // Keep the popup in its owning host tree (remote DOM ownership is unchanged).
      Object.assign(panel.style,{position:'fixed',insetInlineStart:'auto',left:'0px',right:'auto',
        width:width+'px',top:'0px',bottom:'auto',maxHeight:available+'px',zIndex:'10020'});
      scrollList.style.maxHeight=Math.max(34,available-48)+'px';
      const origin=panel.getBoundingClientRect();
      const desiredLeft=Math.max(8,Math.min(rect.left,win.innerWidth-origin.width-8));
      const desiredTop=flip?rect.top-4-origin.height:rect.bottom+4;
      panel.style.left=(desiredLeft-origin.left)+'px';
      panel.style.top=(desiredTop-origin.top)+'px';
    };
    const requestMore=()=>{
      const scrollList=list(),button=signal('.shared-combobox-more');
      if(!scrollList||!button||button.disabled||morePending||scrollList.scrollHeight-scrollList.scrollTop-scrollList.clientHeight>48)return;
      morePending=true;
      // Existing native action boundary forwards a button activation to the
      // worker. Never fabricate an offset or perform the query in the host.
      win.setTimeout(()=>{
        morePending=false;
        if(!disposed&&button.isConnected&&!button.disabled)button.click();
      },0);
    };
    const sync=()=>{
      frame=0;
      if(disposed)return;
      const panel=popup();
      if(!panel){lastPopup=null;return;}
      position();
      if(lastPopup!==panel){lastPopup=panel;search()?.focus({preventScroll:true});}
      requestMore();
    };
    const schedule=()=>{if(!frame)frame=win.requestAnimationFrame(sync);};
    const observer=new MutationObserver(schedule);
    observer.observe(element,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
    const scroll=(event:Event)=>{
      if(event.target===list())requestMore();
      else if(popup())position();
    };
    const outside=(event:MouseEvent)=>{
      const panel=popup();
      if(!panel||event.composedPath().includes(element))return;
      // Dismiss after the host click has been forwarded, never during pointer
      // press, which can interrupt a remote tree commit.
      win.setTimeout(()=>{if(!disposed&&popup()===panel)dismiss();},0);
    };
    const keyboard=(event:KeyboardEvent)=>{
      const anchor=trigger();
      if(!anchor)return;
      const panel=popup();
      if(!event.composedPath().includes(element)&&!(event.key==='Escape'&&panel))return;
      if(event.key==='Escape'&&panel){
        event.preventDefault();event.stopImmediatePropagation();dismiss();anchor.focus({preventScroll:true});return;
      }
      if(event.key==='Tab'&&panel){win.setTimeout(()=>{if(!disposed&&popup()===panel)dismiss();},0);return;}
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();event.stopImmediatePropagation();
        if(!panel){if(!anchor.disabled)anchor.click();return;}
        const items=Array.from(panel.querySelectorAll<HTMLButtonElement>('[role="option"]:not([disabled])'));
        const index=items.indexOf(doc.activeElement as HTMLButtonElement);
        const step=event.key==='ArrowDown'?1:-1;
        const next=index<0?(step>0?0:items.length-1):index+step;
        if(next>=items.length){requestMore();return;}
        if(next<0){search()?.focus({preventScroll:true});return;}
        const item=items[next],scrollList=list();
        if(item&&scrollList){
          item.focus({preventScroll:true});
          const bounds=item.getBoundingClientRect(),viewport=scrollList.getBoundingClientRect();
          if(bounds.bottom>viewport.bottom)scrollList.scrollTop+=bounds.bottom-viewport.bottom;
          else if(bounds.top<viewport.top)scrollList.scrollTop-=viewport.top-bounds.top;
        }
      } else if(event.key==='Enter'&&panel&&doc.activeElement===search()){
        event.preventDefault();event.stopImmediatePropagation();
        panel.querySelector<HTMLButtonElement>('[role="option"]:not([disabled])')?.click();
      }
    };
    doc.addEventListener('click',outside);
    doc.addEventListener('keydown',keyboard,true);
    doc.addEventListener('scroll',scroll,true);
    win.addEventListener('resize',schedule);
    schedule();
    return()=>{disposed=true;observer.disconnect();if(frame)win.cancelAnimationFrame(frame);doc.removeEventListener('click',outside);doc.removeEventListener('keydown',keyboard,true);doc.removeEventListener('scroll',scroll,true);win.removeEventListener('resize',schedule);};
  },[]);
  return <div ref={root} dir="rtl" className="twenty-native-searchable-combobox" style={{...style,position:'relative',minWidth:0,width:'100%'}}>{children}</div>;
});
