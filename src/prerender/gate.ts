/**
 * Runs right after the build-time HTML, before anything is painted. That HTML
 * is the French page of a visitor: it is dropped for members, for people who
 * chose English, and on any other address (Cloudflare serves index.html for
 * every address without a file of its own).
 */
export const GATE_SCRIPT = `(function(){
var d=document,p=d.getElementById('prerendered'),keep=true;
try{
if((location.pathname.replace(/\\/+$/,'')||'/')!==p.getAttribute('data-path'))keep=false;
if(localStorage.getItem('app-language')==='en')keep=false;
for(var i=0;i<localStorage.length;i++)if(/^sb-.+-auth-token$/.test(localStorage.key(i)))keep=false;
var t=localStorage.getItem('app-theme');
if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))d.documentElement.classList.add('dark');
}catch(e){}
if(keep)d.documentElement.classList.add('prerendered');else p.remove();
})();`;
