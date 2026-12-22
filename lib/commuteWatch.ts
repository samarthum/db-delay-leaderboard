import type { AlertFailure } from "./alertCounts";
import { enableNotifications, workerPath } from "./connectionWatch";
import type { Commute, Direction } from "./commutePlan";
import type { Lang } from "./i18n";

export type Alert = { token:string; expires:number; usual:string; plan:Commute };
const key = (dir:Direction) => "zm-commute-alert-v1-"+dir;
const scope = (dir:Direction) => "/connection-alerts/"+dir+"/";
export const changed = "zm:commute-alert";
export const samePlan = (a:Commute|undefined, b:Commute) => a?.slug===b.slug &&
  a.walk===b.walk && a.time===b.time && a.days.length===b.days.length && b.days.every(d=>a.days.includes(d));

export function readAlert(dir:Direction): Alert | null {
  try {
    const a=JSON.parse(localStorage.getItem(key(dir)) ?? "null");
    if (a && /^[a-f0-9]{64}$/.test(a.token) && Number.isFinite(a.expires)) return a;
  } catch { /* Optional storage */ }
  return null;
}

// A parent scope may have an independent departure or connection watch.
// Never subscribe or unsubscribe it when managing a commute.
async function registration(dir:Direction) {
  const reg=await navigator.serviceWorker.getRegistration(scope(dir));
  return reg && new URL(reg.scope).pathname===scope(dir) && reg.active?.scriptURL===location.origin+workerPath
    ? reg : undefined;
}

async function request(method:string, body:object) {
  const res=await fetch("/api/push/", {method,headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(20000),keepalive:true});
  if (!res.ok) throw Error();
  return res.json();
}

export async function alertStatus(dir:Direction, a:Alert) {
  if (a.expires<=Date.now()) return false;
  const {active}=await request("POST",{kind:"status",token:a.token});
  if (typeof active!=="boolean") throw Error();
  if (active && (Notification.permission!=="granted" || !await (await registration(dir))?.pushManager.getSubscription()))
    throw Error();
  return active as boolean;
}

async function unsubscribe(dir:Direction) {
  try {
    const reg=await registration(dir);
    if (!reg || readAlert(dir)) return;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    for (const n of await reg.getNotifications({tag:"commute-"+dir})) n.close();
  } catch { /* The server has already stopped checking. */ }
}

export async function stopAlert(dir:Direction, a:Alert) {
  if (a.expires>Date.now() && !(await request("DELETE",{token:a.token})).ok) throw Error();
  if (readAlert(dir)?.token!==a.token) return;
  localStorage.removeItem(key(dir));
  await unsubscribe(dir);
  window.dispatchEvent(new Event(changed));
}

export async function startAlert(dir:Direction,plan:Commute,usual:string,lang:Lang,publicKey:string): Promise<"activated" | AlertFailure> {
  if (readAlert(dir)) return "failed";
  const permission = await enableNotifications(scope(dir));
  if (permission !== "granted") return permission;
  const reg=await registration(dir);
  if (!reg || readAlert(dir)) return "failed";
  const applicationServerKey=Uint8Array.from(atob(publicKey.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
  let token;
  try {
    const subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    const {slug,time,days,walk}=plan;
    const result=await request("POST",{kind:"commute",lang,dir,slug,time,days,walk,usual,subscription:subscription.toJSON()});
    if (!/^[a-f0-9]{64}$/.test(result.token) || !(result.expires>Date.now())) throw Error();
    token=result.token;
    const saved=JSON.parse(localStorage.getItem("zm-commute-v1") ?? "{}");
    if (!samePlan(saved[dir],plan)) throw Error();
    localStorage.setItem(key(dir),JSON.stringify({token,expires:result.expires,usual,plan}));
    window.dispatchEvent(new Event(changed));
    return "activated";
  } catch {
    if (token) await request("DELETE",{token}).catch(()=>undefined);
    await unsubscribe(dir);
    return "failed";
  }
}
