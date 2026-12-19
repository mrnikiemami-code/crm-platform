// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SearchableCombobox, type ComboboxPage } from '../searchable-combobox';
afterEach(()=>{cleanup();vi.useRealTimers();});
const page=(offset:number):ComboboxPage=>({options:Array.from({length:200},(_,index)=>({id:String(offset+index),label:'Item '+(offset+index)})),nextOffset:offset===0?200:null});
const scrollMetrics=(element:HTMLElement,scrollTop:number)=>{
  Object.defineProperties(element,{clientHeight:{configurable:true,value:240},scrollHeight:{configurable:true,value:6800},scrollTop:{configurable:true,writable:true,value:scrollTop}});
};
describe('central searchable combobox',()=>{
  it('requests the next page exactly once when the scroll position reaches the end, including scrollbar drag',async()=>{
    const load=vi.fn(async (_query:string,offset:number)=>page(offset));
    render(<SearchableCombobox label="Price" value="" loadPage={load} onChange={vi.fn()}/>);
    fireEvent.focus(screen.getByRole('combobox'));
    const list=screen.getByRole('listbox');
    scrollMetrics(list,0);
    await screen.findByText('Item 199');
    expect(load.mock.calls).toEqual([['',0]]);
    scrollMetrics(list,6560);
    fireEvent.scroll(list);
    fireEvent.scroll(list);
    await screen.findByText('Item 399');
    expect(load.mock.calls).toEqual([['',0],['',200]]);
    expect(screen.getAllByRole('option')).toHaveLength(400);
  });
  it('debounces typing and rejects results from an older search',async()=>{
    vi.useFakeTimers();
    let resolveOld:(page:ComboboxPage)=>void=()=>{};
    const load=vi.fn((query:string,_offset:number)=>query===''?new Promise<ComboboxPage>(resolve=>{resolveOld=resolve;}):Promise.resolve({options:[{id:query,label:query}],nextOffset:null}));
    render(<SearchableCombobox label="Price" value="" loadPage={load} onChange={vi.fn()}/>);
    const input=screen.getByRole('combobox');
    fireEvent.focus(input);
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
    fireEvent.change(input,{target:{value:'a'}});
    fireEvent.change(input,{target:{value:'ab'}});
    await act(async()=>{await vi.advanceTimersByTimeAsync(299);});
    expect(load.mock.calls).toEqual([['',0]]);
    await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
    expect(load.mock.calls).toEqual([['',0],['ab',0]]);
    await act(async()=>resolveOld(page(0)));
    expect(screen.queryByText('Item 0')).toBeNull();
    expect(screen.getByRole('option',{name:'ab'})).toBeTruthy();
  });
  it('retains a fixed base price option when the server returns no lists',async()=>{
    const choose=vi.fn();
    render(<SearchableCombobox label="Price" value="" fixedOptions={[{id:'BASE',label:'قیمت پایه کالا'}]} loadPage={async()=>({options:[],nextOffset:null})} onChange={choose}/>);
    fireEvent.focus(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByRole('option',{name:'قیمت پایه کالا'}));
    expect(choose).toHaveBeenCalledWith({id:'BASE',label:'قیمت پایه کالا'});
    await waitFor(()=>expect(screen.queryByRole('listbox')).toBeNull());
  });
});
