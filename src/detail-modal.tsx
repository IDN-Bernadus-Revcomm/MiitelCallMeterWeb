import React,{useEffect,useRef} from 'react';

export function DetailModal({children,onClose,label='Record details',wide=false}:{children:React.ReactNode;onClose:()=>void;label?:string;wide?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;if(!dialog)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';if(!dialog.open)dialog.showModal();return()=>{if(dialog.open)dialog.close();document.body.style.overflow=old}},[]);
  return <dialog ref={ref} className={'detail-modal'+(wide?' detail-modal-wide':'')} aria-label={label} onCancel={e=>{e.preventDefault();onClose()}}>
    {children}
  </dialog>;
}
