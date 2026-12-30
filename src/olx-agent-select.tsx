import {useEffect,useId,useRef,useState} from 'react';
import {Check,ChevronDown,Search,X} from 'lucide-react';

type Props={agents:string[];value:string;onChange:(value:string)=>void;disabled:boolean};

export function OlxAgentSelect({agents,value,onChange,disabled}:Props){
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [active,setActive]=useState(0);
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const search=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
  const id=useId();
  const term=query.trim().toLowerCase();
  // Quotes use the portal's existing exact username search.
  const options=[{label:'All agents',key:''},{label:'No agent',key:'--'},
    ...agents.map(name=>({label:name,key:'"'+name+'"'}))];
  const visible=options.filter(item=>item.label.toLowerCase().includes(term));
  const selected=options.find(option=>option.key===value)?.label??value.slice(1,-1);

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
    setActive(Math.max(0,options.findIndex(item=>item.key===value)));
    setOpen(true);
  }
  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function choose(key:string){
    onChange(key);
    close();
  }
  return <div className="searchable-customer olx-agent-select" ref={root}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}
    onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();close()}}}>
    <button type="button" className="olx-agent-trigger" id="olx-agent" ref={trigger}
      aria-expanded={open} aria-haspopup="listbox" aria-controls={open?id:undefined} disabled={disabled}
      onClick={()=>open?close():show()}
      onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();show()}}}>
      <span>{selected}</span><ChevronDown size={17} className={open?'dropdown-chevron open':'dropdown-chevron'}/>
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
              if(visible[active])choose(visible[active].key);
            }
          }}/>
        {query&&<button type="button" className="text-button" aria-label="Clear agent search"
          onMouseDown={e=>e.preventDefault()} onClick={()=>{setQuery('');setActive(0);search.current?.focus()}}><X size={16}/></button>}
      </div>
      <div className="dropdown-options" ref={list} role="listbox" id={id} aria-label="Agents">
        {visible.map((item,index)=><button type="button" tabIndex={-1} role="option" key={item.key} id={id+'-'+index}
          aria-selected={value===item.key} className={'dropdown-option'+(index===active?' highlighted':'')}
          onMouseDown={e=>e.preventDefault()} onClick={()=>choose(item.key)}>
          <span>{item.label}</span>{value===item.key&&<Check size={16} aria-hidden="true"/>}
        </button>)}
      </div>
      {!visible.length&&<p className="dropdown-message" role="status">No agents found.</p>}
    </div>}
  </div>;
}
