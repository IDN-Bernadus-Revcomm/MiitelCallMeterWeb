import {useEffect,useId,useRef,useState} from 'react';
import {ChevronDown,Search,Square,SquareCheck,X} from 'lucide-react';

type Props={agents:string[];value:string[];onChange:(value:string[])=>void;disabled:boolean};
const label=(name:string)=>name==='--'?'No agent':name;

export function OlxAgentSelect({agents,value,onChange,disabled}:Props){
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [active,setActive]=useState(0);
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const search=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
  const id=useId();
  const term=query.trim().toLowerCase();
  const options=['--',...agents];
  const visible=options.filter(name=>label(name).toLowerCase().includes(term));
  const selected=new Set(value);
  const summary=value.length?value.map(label).join(', '):'All agents';

  useEffect(()=>{
    if(!open)return;
    search.current?.focus({preventScroll:true});
    function outside(event:PointerEvent){
      if(!root.current?.contains(event.target as Node))setOpen(false);
    }
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  useEffect(()=>{
    if(open)list.current?.children[active]?.scrollIntoView({block:'nearest'});
  },[open,active,query]);
  useEffect(()=>{if(disabled)setOpen(false)},[disabled]);

  function show(){
    setQuery('');
    setActive(Math.max(0,options.indexOf(value[0])));
    setOpen(true);
  }
  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function choose(name:string){
    onChange(selected.has(name)?value.filter(n=>n!==name):[...value,name]);
    search.current?.focus({preventScroll:true});
    search.current?.select();
  }
  return <div className="searchable-customer olx-agent-select" ref={root}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}
    onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();close()}}}>
    <button type="button" className="olx-agent-trigger" id="olx-agent" ref={trigger}
      aria-expanded={open} aria-haspopup="listbox" aria-controls={open?id:undefined} disabled={disabled}
      onClick={()=>open?close():show()}
      onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();show()}}}>
      <span title={summary}>{summary}</span>
      {value.length>1&&<small>{value.length} selected</small>}
      <ChevronDown size={17} className={open?'dropdown-chevron open':'dropdown-chevron'}/>
    </button>
    {open&&<div className="searchable-customer-panel">
      <div className="dropdown-search">
        <Search size={17} aria-hidden="true"/>
        <input ref={search} role="combobox" aria-label="Search agents" placeholder="Search agents…"
          autoComplete="off" aria-autocomplete="list" aria-expanded="true" aria-controls={id}
          aria-activedescendant={visible[active]?id+'-'+active:undefined}
          value={query} onChange={e=>{setQuery(e.target.value);setActive(0)}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return;
            if(e.key==='ArrowDown'||e.key==='ArrowUp'){
              e.preventDefault();
              setActive(i=>Math.max(0,Math.min(visible.length-1,i+(e.key==='ArrowDown'?1:-1))));
            }else if(e.key==='Enter'){
              e.preventDefault();
              if(visible[active])choose(visible[active]);
            }
          }}/>
        {query&&<button type="button" className="text-button" aria-label="Clear agent search"
          onMouseDown={e=>e.preventDefault()} onClick={()=>{setQuery('');setActive(0);search.current?.focus()}}><X size={16}/></button>}
      </div>
      <div className="dropdown-options" ref={list} role="listbox" id={id} aria-label="Agents" aria-multiselectable="true">
        {visible.map((name,index)=><button type="button" tabIndex={-1} role="option" key={name} id={id+'-'+index}
          aria-selected={selected.has(name)} className={'dropdown-option'+(index===active?' highlighted':'')}
          onMouseDown={e=>e.preventDefault()} onClick={()=>{setActive(index);choose(name)}}>
          {selected.has(name)?<SquareCheck size={17} aria-hidden="true"/>:<Square size={17} aria-hidden="true"/>}
          <span>{label(name)}</span>
        </button>)}
      </div>
      {!visible.length&&<p className="dropdown-message" role="status">No agents found.</p>}
      <div className="olx-agent-footer">
        <span role="status">{value.length?value.length+' selected':'All agents'}</span>
        <button type="button" className="text-button" disabled={!value.length}
          onClick={()=>{onChange([]);setQuery('');setActive(0);search.current?.focus()}}>Clear all</button>
        <button type="button" className="primary-button" onClick={close}>Done</button>
      </div>
    </div>}
  </div>;
}
