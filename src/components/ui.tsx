import type { ReactNode } from 'react';
export const Header = ({title,children}:{title:ReactNode;children?:ReactNode}) =>
  <header className="flex items-center justify-between py-3"><h1 className="text-2xl font-bold">{title}</h1>{children}</header>;
export const Modal = ({onClose,children}:{onClose:()=>void;children:ReactNode}) =>
  <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60 p-3" onClick={onClose}>
    <div className="glass w-full max-w-md max-h-[85%] overflow-y-auto rounded-3xl !bg-[#15152a]/90 p-5 space-y-3" onClick={e=>e.stopPropagation()}>{children}</div>
  </div>;
export const ErrorBox = ({message,retry}:{message:string;retry:()=>void}) =>
  <div className="glass rounded-3xl p-6 text-center space-y-3"><p>{message}</p><button className="pill on" onClick={retry}>Retry</button></div>;
