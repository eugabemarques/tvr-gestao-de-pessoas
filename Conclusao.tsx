/** Aviso de fim de embarque: faixa (Painel e sino) e janela em que o RH responde se cada pessoa vai dobrar. */
import { useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { IcAncora, IcFechar } from "../componentes/Icones";
import { agruparConclusoes, conclusoes, dobrarConclusao, erroDobraConclusao, type Conclusao, type GrupoConclusao } from "../dominio/conclusao";
import { marcarResolvido } from "../dominio/cadastros";
import { fmt } from "../dominio/datas";
import { etapasPeriodo, nomeBarco } from "../dominio/escala";
import { iniciais, unesc } from "../dominio/texto";
import { loja, perfil, T, toast, useEstado } from "../loja";

const pl = (n: number, um: string, varios: string) => n + " " + (n === 1 ? um : varios);
const quando = (d: number) => (d > T + 1 ? "termina " + ((d + 4) % 7 ? "na segunda" : "no domingo") : d > T ? "termina amanhã" : d === T ? "termina hoje" : d === T - 1 ? "terminou ontem" : "terminou há " + (T - d) + " dias");
const nomes = (l: Conclusao[]) => {
  const n = l.map((x) => unesc(x.p.name).split(" ")[0]);
  return n.length < 2 ? n.join("") : n.length > 3 ? n.slice(0, 3).join(", ") + " e mais " + (n.length - 3) : n.slice(0, -1).join(", ") + " e " + n[n.length - 1];
};

export function FaixaConclusao({ abrir }: { abrir: () => void }) {
  const S = useEstado();
  const l = conclusoes(S, T).filter((x) => !x.res);
  if (!perfil.admin || !l.length) return null;
  const g = agruparConclusoes(l), um = g.length === 1 ? g[0] : null;
  return (
    <div className="f-fx" role="status">
      <span className="r-ic"><IcAncora /></span>
      <p>
        <b>{um ? (unesc(nomeBarco(S, um.boat)) || "Embarque sem barco") + ": embarque " + quando(um.fim) : g.length + " embarques no fim"}</b>
        <small>{nomes(l) + ": falta dizer se " + (l.length === 1 ? "vai dobrar" : "vão dobrar")}</small>
      </p>
      <button type="button" onClick={abrir}>Decidir dobra</button>
    </div>
  );
}

function Corpo() {
  const S = useEstado();
  const todas = conclusoes(S, T), pend = todas.filter((x) => !x.res), ja = todas.filter((x) => x.res);
  const [ab, setAb] = useState<{ k: string; ids: string[] } | null>(null);
  const [n, setN] = useState("7");
  const [err, setErr] = useState("");
  const abrirForm = (k: string, l: Conclusao[]) => { setErr(""); setN("7"); setAb({ k, ids: l.map((x) => x.key) }); };
  const podeDobrar = (x: Conclusao) => x.p.embark === x.q.ini || perfil.corrigeEmbarques;

  const naoDobra = (l: Conclusao[]) => {
    loja.mutar((E) => l.forEach((x) => marcarResolvido(E, x.key, true)));
    setAb(null);
    toast(l.length === 1 ? unesc(l[0].p.name) + " não vai dobrar." : pl(l.length, "pessoa", "pessoas") + " sem dobra.");
  };
  const dobrar = (l: Conclusao[]) => {
    const d = Number(n);
    for (const x of l) {
      const e = erroDobraConclusao(S, x, d);
      if (e) return setErr((l.length > 1 && d >= 1 && d <= 60 ? unesc(x.p.name) + ": " : "") + e);
    }
    loja.mutar((E) => l.forEach((x) => dobrarConclusao(E, x, d, T)));
    setAb(null);
    toast("Dobra de " + pl(d, "dia registrada", "dias registrada") + " para " + (l.length === 1 ? unesc(l[0].p.name) : pl(l.length, "pessoa", "pessoas")) + ".");
  };
  const form = (l: Conclusao[]) => {
    const d = Number(n), ok = Number.isInteger(d) && d >= 1 && d <= 60;
    const e = ok ? etapasPeriodo({ ...l[0].q, dobra: l[0].q.dobra + d }) : null;
    return (
      <form noValidate className="f-form" onSubmit={(ev) => { ev.preventDefault(); dobrar(l); }}>
        <label htmlFor="f-dias">Quantos dias de dobra?</label>
        <div className="f-dias">
          {[7, 14, 21].map((x) => <button type="button" key={x} aria-pressed={d === x} onClick={() => { setN(String(x)); setErr(""); }}>{x}</button>)}
          <input id="f-dias" type="number" inputMode="numeric" min={1} max={60} value={n} autoFocus onFocus={(ev) => ev.target.select()} onChange={(ev) => { setN(ev.target.value); setErr(""); }} />
        </div>
        {/* no grupo, a folga de cada um pode ser diferente: mostra só a data em comum */}
        {e ? <p>{"A bordo até " + fmt(e.ultimoBordo) + (l.length === 1 && !l[0].q.livre ? ", folga até " + fmt(e.folgaFim) : "")}</p> : null}
        {err ? <p role="alert" className="f-err">{err}</p> : null}
        <div className="f-ac">
          <button type="submit" className="f-ok">Registrar dobra</button>
          <button type="button" onClick={() => setAb(null)}>Cancelar</button>
        </div>
      </form>
    );
  };
  const grupo = (g: GrupoConclusao) => {
    const dob = g.itens.filter(podeDobrar), aberto = ab?.k === g.k;
    return (
      <section className="f-g" key={g.k} aria-label={unesc(nomeBarco(S, g.boat)) || "Sem barco definido"}>
        <h3>{unesc(nomeBarco(S, g.boat)) || "Sem barco definido"}<small>{quando(g.fim).replace("t", "T") + ", " + fmt(g.fim).slice(0, 5)}</small></h3>
        {g.itens.length > 1 ? (
          aberto ? form(dob) : (
            <div className="f-eq">
              <span>Equipe toda</span>
              <span className="f-ac">
                {dob.length === g.itens.length ? <button type="button" onClick={() => abrirForm(g.k, dob)}>Todos dobram</button> : null}
                <button type="button" onClick={() => naoDobra(g.itens)}>Ninguém dobra</button>
              </span>
            </div>
          )
        ) : null}
        <ul>
          {g.itens.map((x) => (
            <li key={x.key}>
              <div className="f-p">
                <span className="r-in">{iniciais(unesc(x.p.name))}</span>
                <span className="f-n"><b>{unesc(x.p.name)}</b><small>{x.e.A + " dias a bordo" + (x.q.dobra ? ", com " + x.q.dobra + " de dobra" : "") + (x.prox ? ". Próximo embarque em " + fmt(x.prox).slice(0, 5) : "")}</small></span>
                {ab?.k === x.key ? null : (
                  <span className="f-ac">
                    {podeDobrar(x) ? <button type="button" className="f-ok" onClick={() => abrirForm(x.key, [x])}>Vai dobrar</button> : null}
                    <button type="button" onClick={() => naoDobra([x])}>Não vai</button>
                  </span>
                )}
              </div>
              {ab?.k === x.key ? form([x]) : null}
            </li>
          ))}
        </ul>
      </section>
    );
  };
  return (
    <>
      {pend.length ? agruparConclusoes(pend).map(grupo) : <p className="empty">Tudo respondido. O próximo aviso aparece 1 dia antes de outro embarque terminar (na sexta, se cair no fim de semana).</p>}
      {ja.length ? (
        <details className="f-ja">
          <summary>{"Já respondidos (" + ja.length + ")"}</summary>
          <ul>
            {ja.map((x) => (
              <li key={x.key} className="f-p">
                <span className="f-n"><b>{unesc(x.p.name)}</b><small>{(x.q.dobra ? "Dobra de " + pl(x.q.dobra, "dia", "dias") + ", até " : "Sem dobra, até ") + fmt(x.e.ultimoBordo)}</small></span>
                <span className="f-ac"><button type="button" onClick={() => loja.mutar((E) => marcarResolvido(E, x.key, false))}>Reabrir</button></span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

export function ConclusaoDialogo({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} rotulo="t-fim" fecharFora className="panel dlg r-dlg f-dlg">
      <div className="lhead"><h2 id="t-fim">Fim de embarque</h2><button type="button" className="bell" aria-label="Fechar" onClick={aoFechar}><IcFechar /></button></div>
      {aberto ? <Corpo /> : null}
    </Dialogo>
  );
}
