import { ArrowDownToLine } from 'lucide-react';
import './downloads.css';

const release = 'https://github.com/linhengchang/CodexQueue/releases/';
const tag = 'release_v1.0';
const bootstrap = import.meta.env.VITE_BOOTSTRAP;
const packages = bootstrap ? [['Mac · Apple 芯片', 'AutoWork-mac-arm64.zip']] : [
  ['Mac · Apple 芯片', 'AutoWork-mac-arm64.dmg'],
  ['Mac · Intel', 'AutoWork-mac-x64.dmg'],
  ['Windows · x64', 'AutoWork-win-x64.exe'],
];
export function Downloads() {
  return <section className="downloads">
    <div><strong>Auto Work</strong> <small>{tag}</small>
    <p>只读预览 · 安装后在本机使用，需 Git 和已登录的 Codex CLI。</p></div>
    <div>{packages.map(([name,file]) => <a key={file} href={bootstrap ? './'+file : release+'download/'+tag+'/'+file}><ArrowDownToLine size={15}/>{name}</a>)}
    <a className="source" href={bootstrap ? 'https://github.com/linhengchang/CodexQueue' : release+'tag/'+tag}>{bootstrap ? 'GitHub' : 'GitHub Releases'} ↗</a></div>
  </section>;
}
