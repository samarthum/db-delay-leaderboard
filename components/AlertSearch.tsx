"use client";

import { useState } from "react";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";

const normalize = (value:string) => value.toUpperCase().replace(/[\s-]+/g,"");

export function AlertSearch({lang,trains}:{lang:Lang; trains:[string,string][]}) {
  const t = makeT(lang);
  const [query,setQuery] = useState("");
  const [active,setActive] = useState(-1);
  const term = normalize(query);
  const nameOf = (name:string) => /^\d/.test(term) ? name.split(" ")[1] : normalize(name);
  const matches = term ? trains.filter(([name]) => nameOf(name)?.startsWith(term)) : [];
  const exact = matches.filter(([name]) => nameOf(name) === term);
  const options = [...exact,...matches.filter(([name]) => nameOf(name) !== term)].slice(0,7);
  const href = (slug:string) => route(lang,"train",slug)+"#train-alert";
  return (
    <form className="alarm-search" role="search" onSubmit={e => {
      e.preventDefault();
      const match = active >= 0 ? options[active] : exact.length === 1 ? exact[0] : options.length === 1 ? options[0] : null;
      if (match) window.location.assign(href(match[1]));
      else document.getElementById("alarm-number")?.focus();
    }}>
      <label htmlFor="alarm-number">{t("alarm.train")}</label>
      <div className="alarm-field">
        <input id="alarm-number" type="search" autoComplete="off" placeholder="ICE 1541" required maxLength={16}
          value={query} onChange={e=>{setQuery(e.target.value); setActive(-1);}}
          aria-controls="alarm-results" role="combobox" aria-autocomplete="list" aria-expanded={!!options.length}
          aria-activedescendant={active >= 0 ? "alarm-"+active : undefined}
          onKeyDown={e=>{
            if (e.key==="Escape") { setQuery(""); setActive(-1); }
            if (!options.length || !["ArrowDown","ArrowUp"].includes(e.key)) return;
            e.preventDefault();
            setActive(i=> (i<0 && e.key==="ArrowUp") ? options.length-1 :
              (i+(e.key==="ArrowDown"?1:-1)+options.length)%options.length);
          }}/>
        <button type="submit">{t("alarm.go")}</button>
      </div>
      <div id="alarm-results" role="listbox" aria-label={t("alarm.choose")}>
        {options.map(([name,slug],i)=>
          <a key={slug} id={"alarm-"+i} href={href(slug)} role="option" aria-selected={i===active}
            className="rowlink"><span>{name}</span></a>)}
      </div>
      {term && !options.length && <p role="status">{t("alarm.empty")}</p>}
    </form>
  );
}
