/** Pop-up de um bloco da tela Cursos: quem está vencido ou a vencer (ou em dia) naquele curso, com a renovação em andamento. */
import { useEffect, useRef, useState } from "react";
import { useAcoes } from "../acoes";
import { Chip, Dialogo, subSituacao } from "../componentes/Comuns";
import { IcFechar } from "../componentes/Icones";
import { marcarRenovacao } from "../dominio/cadastros";
import { DATA_MAX, diaIso, fmt, toDay } from "../dominio/datas";
import { barcoDoDia, etapasPeriodo, nomeBarco, periodos, pessoa, situacao } from "../dominio/escala";
import { iniciais, unesc } from "../dominio/texto";
import type { Curso, Pessoa } from "../dominio/tipos";
import { estadoQualquer, isAso, type BlocoCurso, type ChaveFaixaBloco } from "../dominio/validade";
import { loja, T, toast, useEstado } from "../loja";

const chave = (c: Curso) => c.pid + "|" + c.name;
const dias = (d: number) => (d === 1 ? "1 dia" : d + " dias");
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const estado = (c: Curso) => {
  const d = c.valid - T;
  return d < 0 ? "Vencido há " + dias(-d) : d === 0 ? "Vence hoje" : d <= 90 ? "Vence em " + dias(d) : "Em dia";
};

function Corpo({ b, faixa }: { b: BlocoCurso; faixa: ChaveFaixaBloco }) {
  const S = useEstado();
  const acoes = useAcoes();
  const [emDia, setEmDia] = useState(faixa === "ok");
  const [busca, setBusca] = useState("");
  const [ab, setAb] = useState<string | null>(null);
  const [data, setData] = useState("");
  const [err, setErr] = useState("");
  const alvo = useRef<HTMLElement>(null);
  // abre já na faixa clicada
  useEffect(() => { alvo.current?.scrollIntoView({ block: "nearest" }); }, []);

  const faixas = b.faixas.filter((f) => (f.k === "ok") === emDia);
  const soma = (ok: boolean) => b.faixas.filter((f) => (f.k === "ok") === ok).reduce((n, f) => n + f.itens.length, 0);
  const nome = (c: Curso) => unesc(pessoa(S, c.pid)?.name ?? "—");
  const passa = (c: Curso) => semAcento(nome(c)).includes(semAcento(busca.trim()));
  const lista = faixas.map((f) => ({ ...f, itens: f.itens.filter(passa) })).filter((f) => f.itens.length);
  const total = soma(emDia);

  const onde = (p: Pessoa) => {
    const z = situacao(S, p, T), bc = unesc(nomeBarco(S, barcoDoDia(S, p, T)));
    return z.k === "none" ? unesc(p.role) : z.k === "emb" ? "A bordo" + (bc ? ", " + bc : "") + ", " + subSituacao(z) : z.k === "folga" ? "De folga, " + subSituacao(z) : z.k === "ferias" ? "Férias " + subSituacao(z) : z.k === "aguardando" && !Number.isFinite(z.proximo) ? "Sem embarque marcado" : subSituacao(z).replace(/^./, (x) => x.toUpperCase());
  };
  const abrirForm = (c: Curso) => { setErr(""); setData(c.renova != null ? diaIso(c.renova) : ""); setAb(chave(c)); };
  const salvar = (c: Curso) => {
    const d = data ? toDay(data) : NaN;
    if (!Number.isFinite(d)) return setErr("Informe a data da renovação.");
    if (d < T) return setErr("A data já passou. Se a renovação foi feita, lance a nova validade em Renovar.");
    loja.mutar((E) => marcarRenovacao(E, chave(c), d));
    setAb(null);
    toast("Renovação de " + nome(c) + " marcada para " + fmt(d) + ".");
  };
  const form = (c: Curso, p: Pessoa) => {
    const d = data ? toDay(data) : NaN;
    const emb = Number.isFinite(d) ? periodos(p, S.hist).map(etapasPeriodo).find((e) => d >= e.ida && d <= e.volta) : undefined;
    return (
      <form noValidate className="f-form" onSubmit={(e) => { e.preventDefault(); salvar(c); }}>
        <label htmlFor="c-ren">Quando será a renovação?</label>
        <input id="c-ren" type="date" min={diaIso(T)} max={DATA_MAX} value={data} autoFocus onChange={(e) => { setData(e.target.value); setErr(""); }} />
        {emb ? <p className="c-av">{"Nessa data, estará embarcado (até " + fmt(emb.volta) + ")."}</p> : Number.isFinite(d) && d > c.valid && c.valid >= T ? <p className="c-av">{"Vence antes, em " + fmt(c.valid) + "."}</p> : null}
        {err ? <p role="alert" className="f-err">{err}</p> : null}
        <div className="f-ac">
          <button type="submit" className="f-ok">Salvar data</button>
          {c.renova != null ? <button type="button" onClick={() => { loja.mutar((E) => marcarRenovacao(E, chave(c), null)); setAb(null); toast("Renovação desmarcada."); }}>Desmarcar</button> : null}
          <button type="button" onClick={() => setAb(null)}>Cancelar</button>
        </div>
      </form>
    );
  };
  return (
    <>
      <div className="c-top">
        <div className="r-ab" role="group" aria-label="Mostrar">
          <button type="button" aria-pressed={!emDia} onClick={() => { setEmDia(false); setAb(null); }}>Vencidos e a vencer <em>{soma(false)}</em></button>
          <button type="button" aria-pressed={emDia} onClick={() => { setEmDia(true); setAb(null); }}>Em dia <em>{soma(true)}</em></button>
        </div>
        {total > 8 ? <input type="search" aria-label="Buscar pessoa" placeholder="Buscar pessoa" value={busca} onChange={(e) => setBusca(e.target.value)} /> : null}
      </div>
      {lista.map((f) => (
        <section className="f-g" key={f.k} ref={f.k === faixa ? alvo : undefined}>
          {emDia ? null : <h3><span className={"c-ft c-f" + f.k}>{f.rotulo}</span><small>{f.itens.length}</small></h3>}
          <ul>
            {f.itens.map((c) => {
              const p = pessoa(S, c.pid), s = estadoQualquer(c, T), k = chave(c), atrasada = c.renova != null && c.renova < T;
              return (
                <li key={k}>
                  <div className="f-p">
                    <span className="r-in">{iniciais(nome(c))}</span>
                    <span className="f-n">
                      <button type="button" className="linkb" disabled={!p} onClick={() => p && acoes.abrirPasta(p.id)}>{nome(c)}</button>
                      {p?.inativo ? <> <Chip k="off">Inativo</Chip></> : null}
                      <small>{(isAso(c) && c.name !== "ASO" ? c.name + ". " : "") + (p ? onde(p) : "")}</small>
                    </span>
                    <span className="c-va"><b>{fmt(c.valid)}</b>{emDia ? null : <small className={"c-t" + s.k}>{estado(c)}</small>}</span>
                    <span className="f-ac">
                      {emDia ? null : c.renova == null ? <button type="button" onClick={() => abrirForm(c)}>Agendar</button>
                        : <button type="button" className={"c-ren" + (atrasada ? " at" : "")} title="Mudar a data da renovação" onClick={() => abrirForm(c)}>{(atrasada ? "Era " : "Renova ") + fmt(c.renova).slice(0, 5)}</button>}
                      <button type="button" className={emDia ? "" : "f-ok"} onClick={() => acoes.abrirCurso(k, b.tipo)}>{emDia ? "Editar" : "Renovar"}</button>
                    </span>
                  </div>
                  {atrasada && ab !== k ? <p className="c-av">A data marcada passou. Se renovou, lance a nova validade em Renovar. Se não, marque outra data.</p> : null}
                  {ab === k && p ? form(c, p) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {lista.length ? null : <p className="empty">{busca.trim() ? "Ninguém com esse nome nesta lista." : emDia ? "Ninguém em dia neste curso." : "Ninguém vencido nem a vencer. Tudo em dia."}</p>}
    </>
  );
}

export function ListaCurso({ b, faixa, aoFechar }: { b: BlocoCurso; faixa: ChaveFaixaBloco | null; aoFechar: () => void }) {
  const id = "lc-" + b.nome.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return (
    <Dialogo aberto={!!faixa} aoFechar={aoFechar} rotulo={id} fecharFora className="panel dlg f-dlg c-dlg">
      <div className="lhead"><h2 id={id}>{b.nome}</h2><button type="button" className="bell" aria-label="Fechar" onClick={aoFechar}><IcFechar /></button></div>
      {faixa ? <Corpo b={b} faixa={faixa} /> : null}
    </Dialogo>
  );
}
