/** Página inicial: indicadores, embarques e desembarques próximos, o que resolver primeiro, vencimentos e quem está a bordo. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useAcoes } from "../acoes";
import { FaixaConclusao } from "../dialogos/Conclusao";
import { ChipSituacao, Chip, Dialogo, subSituacao } from "../componentes/Comuns";
import { IcAncora, IcBarco, IcCursos, IcFechar, IcRelogio } from "../componentes/Icones";
import { fmt } from "../dominio/datas";
import { emPreAdmissao, nomeSetor } from "../dominio/documentos";
import { barcoDoDia, etapasPeriodo, nomeBarco, periodos, pessoa, situacao } from "../dominio/escala";
import { equipeDoProjeto, grupoDe, projetosAtivos, resumoEquipe, type GrupoEquipe, type Integrante } from "../dominio/projetos";
import { compararNomes, iniciais, unesc } from "../dominio/texto";
import type { Curso, Pessoa } from "../dominio/tipos";
import { estadoQualquer, isAso, isNoruegues } from "../dominio/validade";
import { T, toast, useEstado } from "../loja";
import { larguras, lerArranjo, PADRAO, salvarArranjo, useOrdenar, type Arranjo } from "./personalizar";

type Tipo = "todos" | "curso" | "aso" | "nor";
type Janela = { t: string; pes?: Integrante[]; cur?: Curso[] };
const pl = (n: number, um: string, varios: string) => n + " " + (n === 1 ? um : varios);
/** Quantas pessoas cada lista mostra antes do "Ver todos". */
const LIM = 5;
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const quando = (d: number) => (d === T ? "hoje" : d === T + 1 ? "amanhã" : "em " + (d - T) + " dias");
const Data = ({ d }: { d: number }) => <span className="r-dt"><b>{fmt(d).slice(0, 2)}</b>{MES[+fmt(d).slice(3, 5) - 1]}</span>;

export function PainelNovo({ oculto, editar, setEditar, irPara }: { oculto: boolean; editar: boolean; setEditar: (v: boolean) => void; irPara: (t: "escala" | "projetos") => void }) {
  const S = useEstado();
  const acoes = useAcoes();
  const [jan, setJan] = useState<Janela | null>(null);
  const [prazo, setPrazo] = useState(30);
  const [aba, setAba] = useState<"mov" | "proj">("mov");
  const [projSel, setProjSel] = useState<number | null>(null);
  const [grupoSel, setGrupoSel] = useState<GrupoEquipe | null>(null);
  const [tipo, setTipo] = useState<Tipo>("todos");
  /* ---------- arranjo dos blocos, escolhido por cada pessoa ---------- */
  const [salvo, setSalvo] = useState<Arranjo>(lerArranjo);
  const [rasc, setRasc] = useState<Arranjo>(salvo);
  const raiz = useRef<HTMLDivElement>(null);
  const mudar = useCallback((f: (a: Arranjo) => Arranjo) => setRasc(f), []);
  const { barra, fantasma, arrastando } = useOrdenar(raiz, rasc, mudar, editar && !oculto);
  useEffect(() => { if (editar) setRasc(salvo); }, [editar, salvo]);
  useEffect(() => { if (oculto) setEditar(false); }, [oculto, setEditar]);
  useEffect(() => {
    if (!editar) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setEditar(false); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [editar, setEditar]);
  if (oculto) return null;

  /* ---------- equipe hoje e há 30 dias ---------- */
  const equipe: Integrante[] = S.people.filter((p) => p.embark != null).map((p) => ({ p, z: situacao(S, p, T) })).sort((a, b) => compararNomes(a.p.name, b.p.name));
  const do_ = (g: GrupoEquipe) => equipe.filter((x) => grupoDe(x.z) === g);
  const bordo = do_("bordo"), folga = do_("folga"), transl = do_("translado");
  /** Situação do colaborador num dia qualquer, pelos embarques registrados. */
  const noDia = (p: Pessoa) => {
    const l = periodos(p, S.hist).map((x) => ({ e: etapasPeriodo(x), livre: x.livre })).sort((a, b) => b.e.ini - a.e.ini);
    return (d: number): "bordo" | "folga" | "translado" | "" => {
      const x = l.find((y) => d >= y.e.ida);
      if (!x) return "";
      if (d < x.e.ini) return "translado";
      if (d <= x.e.ultimoBordo) return "bordo";
      if (d <= x.e.volta) return "translado";
      return !x.livre && d <= x.e.folgaFim ? "folga" : "";
    };
  };
  const antes = equipe.map((x) => noDia(x.p)(T - 30));
  const era = (k: string) => { const n = antes.filter((x) => x === k).length; return (n === 1 ? "era " : "eram ") + n + " há 30 dias"; };
  const dif = (atual: number, k: string) => {
    const d = atual - antes.filter((x) => x === k).length;
    return d > 0 ? "+" + d : d < 0 ? "−" + -d : "=";
  };

  /* ---------- cursos e exames ---------- */
  const gente = new Map(S.people.map((p) => [String(p.id), p]));
  const cobrados = S.courses.filter((c) => {
    const p = gente.get(String(c.pid));
    return !!p && !p.inativo && !(isAso(c) && emPreAdmissao(p));
  });
  const doTipo = cobrados.filter((c) => tipo === "todos" || (tipo === "aso" ? isAso(c) : tipo === "nor" ? isNoruegues(c) : !isAso(c) && !isNoruegues(c)));
  const vencidos = doTipo.filter((c) => c.valid < T), aVencer = doTipo.filter((c) => c.valid >= T && c.valid - T <= 90), emDia = doTipo.filter((c) => c.valid - T > 90);
  const todosVenc = cobrados.filter((c) => c.valid < T);
  const vencBordo = todosVenc.filter((c) => bordo.some((x) => x.p.id == c.pid)).length;
  const tot = doTipo.length || 1;
  const perc = (n: number) => Math.round((n / tot) * 100) + "%";
  const ANEIS: [string, string, Curso[]][] = [["ok", "Em dia", emDia], ["warn", "Vencem em até 90 dias", aVencer], ["bad", "Vencidos", vencidos]];

  /* ---------- embarques e desembarques ---------- */
  const etapas = equipe.flatMap(({ p }) => periodos(p, S.hist).map((x) => ({ p, e: etapasPeriodo(x), barco: unesc(nomeBarco(S, x.boat ?? p.boat)) })));
  const dentro = (d: number) => d >= T && d <= T + prazo;
  const sobem = etapas.filter((x) => dentro(x.e.ini)).sort((a, b) => a.e.ini - b.e.ini);
  const descem = etapas.filter((x) => dentro(x.e.ultimoBordo)).sort((a, b) => a.e.ultimoBordo - b.e.ultimoBordo);
  const semData = equipe.filter((x) => x.z.k === "aguardando" && !Number.isFinite(x.z.proximo));
  /** Documentos de quem vai embarcar: vencidos hoje ou que vencem antes do desembarque. */
  const docs = (x: (typeof etapas)[number]) => {
    const l = cobrados.filter((c) => c.pid == x.p.id && c.valid <= x.e.ultimoBordo), v = l.filter((c) => c.valid < x.e.ini).length;
    const t = v ? pl(v, "vencido", "vencidos") : l.length ? l.length + " a vencer" : "Em dia";
    return <em className={"r-p " + (v ? "bad" : l.length ? "warn" : "ok")} title={v ? "Vencidos na data do embarque" : l.length ? "Vencem antes do desembarque" : "Validades em dia até o desembarque"}>{t}</em>;
  };

  /* ---------- resolver primeiro ---------- */
  const urg = cobrados.filter((c) => c.valid - T <= 60).map((c) => {
    const x = equipe.find((y) => y.p.id == c.pid), v = c.valid < T;
    const noBarco = !!x && x.z.k === "emb" && c.valid <= x.z.fim;
    const vai = etapas.find((y) => y.p.id == c.pid && y.e.ini > T && c.valid <= y.e.ultimoBordo);
    return { c, v, n: noBarco ? (v ? 0 : 2) : vai ? (v ? 0 : 1) : v ? 1 : 3, m: noBarco ? (v ? "Está a bordo" : "Vence a bordo") : vai ? "Embarca " + quando(vai.e.ini) : "" };
  }).sort((a, b) => a.n - b.n || a.c.valid - b.c.valid);

  /* ---------- a bordo, por barco ---------- */
  const barcos = S.boats.map((b) => ({ id: b.id, nome: unesc(b.name), eq: bordo.filter((x) => barcoDoDia(S, x.p, T) == b.id) })).filter((b) => b.eq.length).sort((a, b) => b.eq.length - a.eq.length || compararNomes(a.nome, b.nome));

  const kpi = (cls: string, ic: ReactNode, rot: string, n: number, pill: string, pk: string, sub: string, j: Janela) => (
    <button type="button" className={"r-k " + cls} onClick={() => setJan(j)}>
      <span className="r-ic">{ic}</span>
      <span className={"r-p " + pk}>{pill}</span>
      <span className="r-r">{rot}</span>
      <span className="r-n"><b>{n}</b><small>{sub}</small></span>
    </button>
  );
  const arco = (r: number, n: number, k: string) => {
    // anel de 270°, a partir de baixo, no sentido horário
    const c = 2 * Math.PI * r, v = c * 0.75;
    return (
      <g key={k} transform="rotate(90 75 75)" fill="none" strokeWidth="9" strokeLinecap="round">
        <circle cx="75" cy="75" r={r} className="r-tri" strokeDasharray={v + " " + c} />
        {n ? <circle cx="75" cy="75" r={r} className={"s-" + k} strokeDasharray={Math.max(0.1, v * (n / tot)) + " " + c} /> : null}
      </g>
    );
  };

  const abrirCurso = (c: Curso) => acoes.abrirCurso(c.pid + "|" + c.name, isAso(c) ? "a" : isNoruegues(c) ? "n" : "c");
  const mais = (l: typeof etapas, t: string) =>
    l.length > LIM ? <button type="button" className="r-ver" onClick={() => setJan({ t, pes: l.map((x) => ({ p: x.p, z: situacao(S, x.p, T) })) })}>Ver todos os {l.length}</button> : null;
  /* ---------- projetos ativos ---------- */
  const projs = projetosAtivos(S).map((pr) => ({ pr, eq: equipeDoProjeto(S, pr, T) }));
  // sem escolha, abre no projeto com mais gente a bordo
  const pj = projs.find((x) => x.pr.id === projSel) || [...projs].sort((a, b) => resumoEquipe(b.eq).bordo - resumoEquipe(a.eq).bordo)[0];
  const rs = pj ? resumoEquipe(pj.eq) : null;
  const SIT: [GrupoEquipe, string, string][] = [["bordo", "A bordo", "k-sea"], ["translado", "Translado", "k-warn"], ["folga", "De folga", "k-ok"], ["aguardando", "Aguardando", "k-none"], ["ferias", "Férias", "k-vac"], ["semEscala", "Sem escala", "k-none"]];
  const sit = rs ? SIT.filter(([g], i) => i < 3 || rs[g]) : [];
  const gAtivo = rs ? (grupoSel && rs[grupoSel] ? grupoSel : sit.find(([g]) => rs[g])?.[0] ?? null) : null;
  const blProj = (
    <div className="r-pj" role="tabpanel" id="r-pn-proj" aria-labelledby="r-ab-proj">
      {pj && rs ? (
        <>
          <ul className="r-pjl" aria-label="Projetos ativos">
            {projs.map(({ pr, eq }) => (
              <li key={pr.id}>
                <button type="button" aria-pressed={pr.id === pj.pr.id} onClick={() => { setProjSel(pr.id); setGrupoSel(null); }}>
                  <span><b>{unesc(pr.name)}</b><small>{nomeSetor(pr.setor)}</small></span><em>{eq.length}</em>
                </button>
              </li>
            ))}
          </ul>
          <div className="r-pjd">
            <h3>{unesc(pj.pr.name)}<small>{nomeSetor(pj.pr.setor) + ", " + pl(pj.eq.length, "colaborador", "colaboradores")}</small></h3>
            {pj.eq.length ? (
              <>
                <div className="r-pjs" role="group" aria-label="Situação da equipe">
                  {sit.map(([g, l, k]) => (
                    <button type="button" key={g} className={k} disabled={!rs[g]} aria-pressed={g === gAtivo} onClick={() => setGrupoSel(g)}><b>{rs[g]}</b><span>{l}</span></button>
                  ))}
                </div>
                <ul className="r-pjp">
                  {pj.eq.filter((x) => grupoDe(x.z) === gAtivo).map(({ p, z }) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => acoes.abrirPasta(p.id)}>
                        <span className="r-in">{iniciais(unesc(p.name))}</span>
                        <span><b>{unesc(p.name)}</b><small>{unesc(p.role)}</small></span>
                        <span><b>{unesc(nomeBarco(S, barcoDoDia(S, p, T))) || "Sem barco"}</b><small>{subSituacao(z)}</small></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="empty">Ninguém neste projeto ainda. Escolha o projeto na ficha do colaborador.</p>}
          </div>
        </>
      ) : <p className="empty">Nenhum projeto ativo. Cadastre os projetos na tela Projetos.</p>}
    </div>
  );
  const ABAS = [["mov", "Embarques", " e desembarques", null], ["proj", "Projetos", " ativos", projs.length]] as const;
  const blMov = (
    <section className="r-c r-mov" aria-label="Embarques, desembarques e projetos">
      <div className="r-h">
        <div className="r-ab" role="tablist">
          {ABAS.map(([k, t, r, n]) => (
            <button type="button" role="tab" key={k} id={"r-ab-" + k} aria-controls={"r-pn-" + k} aria-selected={aba === k} tabIndex={aba === k ? 0 : -1} onClick={() => setAba(k)}
              onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const o = k === "mov" ? "proj" : "mov"; setAba(o); document.getElementById("r-ab-" + o)?.focus(); } }}>
              <span>{t}<span className="r-abr">{r}</span></span>{n == null ? null : <em>{n}</em>}
            </button>
          ))}
        </div>
        {aba === "mov" ? (
          <select id="r-prazo" aria-label="Período" value={prazo} onChange={(e) => setPrazo(+e.target.value)}>
            <option value={7}>7 dias</option><option value={15}>15 dias</option><option value={30}>30 dias</option><option value={60}>60 dias</option>
          </select>
        ) : <button type="button" className="r-ver r-irp" onClick={() => irPara("projetos")}>Abrir projetos</button>}
      </div>
      {aba === "proj" ? blProj : (
      <div className="r-pm" role="tabpanel" id="r-pn-mov" aria-labelledby="r-ab-mov">
      <div className="r-mv">
        <div>
          <h3>Vão embarcar <b>{sobem.length}</b></h3>
          <ul>
            {sobem.slice(0, LIM).map((x) => (
              <li key={x.p.id + "-" + x.e.ini}><button type="button" onClick={() => acoes.abrirPasta(x.p.id)}><Data d={x.e.ini} /><span><b>{unesc(x.p.name)}</b><small>{[x.barco, quando(x.e.ini)].filter(Boolean).join(", ")}</small></span>{docs(x)}</button></li>
            ))}
          </ul>
          {mais(sobem, "Vão embarcar")}
          {sobem.length ? null : <p className="empty">Nenhum embarque registrado neste período.</p>}
        </div>
        <div>
          <h3>Vão desembarcar <b>{descem.length}</b></h3>
          <ul>
            {descem.slice(0, LIM).map((x) => (
              <li key={x.p.id + "-" + x.e.ini}><button type="button" onClick={() => acoes.abrirPasta(x.p.id)}><Data d={x.e.ultimoBordo} /><span><b>{unesc(x.p.name)}</b><small>{[x.barco, quando(x.e.ultimoBordo)].filter(Boolean).join(", ")}</small></span></button></li>
            ))}
          </ul>
          {mais(descem, "Vão desembarcar")}
          {descem.length ? null : <p className="empty">Nenhum desembarque neste período.</p>}
        </div>
      </div>
      {semData.length ? (
        <div className="r-sem">
          <span className="r-ic"><IcRelogio /></span>
          <p><b>{semData.length === 1 ? "1 pessoa sem data de embarque" : semData.length + " pessoas sem data de embarque"}</b><small>{semData.slice(0, 3).map((x) => unesc(x.p.name)).join(", ") + (semData.length > 3 ? " e mais " + (semData.length - 3) : "")}</small></p>
          <button type="button" onClick={() => irPara("escala")}>Registrar embarque</button>
        </div>
      ) : null}
      </div>
      )}
    </section>
  );
  const blUrg = (max: number) => (
    <section className="r-c" aria-labelledby="r-t4">
      <div className="r-h">
        <div><h2 id="r-t4">Resolver primeiro</h2><p>Vencidos ou vencendo em até 60 dias</p></div>
      </div>
      <ul className="r-ur">
        {urg.slice(0, max).map(({ c, v, m }) => (
          <li key={c.pid + "|" + c.name}>
            <button type="button" onClick={() => abrirCurso(c)}>
              <span><b>{unesc(pessoa(S, c.pid)?.name ?? "—")}</b><small>{c.name}</small></span>
              <span><em className={"r-p " + (v ? "bad" : "warn")}>{v ? "Vencido há " + pl(T - c.valid, "dia", "dias") : c.valid === T ? "Vence hoje" : "Vence " + quando(c.valid)}</em><small>{c.renova != null && c.renova >= T ? "Renova em " + fmt(c.renova).slice(0, 5) : m || fmt(c.valid)}</small></span>
            </button>
          </li>
        ))}
      </ul>
      {urg.length ? null : <p className="empty">Nada vencido nem vencendo nos próximos 60 dias.</p>}
      {urg.length > max ? <button type="button" className="r-ver" onClick={() => setJan({ t: "Resolver primeiro", cur: urg.map((x) => x.c) })}>Ver todos os {urg.length}</button> : null}
    </section>
  );
  const blVen = (
    <section className="r-c r-ven" aria-labelledby="r-t2">
          <div className="r-h">
            <div><h2 id="r-t2">Vencimentos</h2><p>Cursos e exames</p></div>
            <select id="r-tipo" aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
              <option value="todos">Todos</option><option value="curso">Cursos</option><option value="aso">ASO</option><option value="nor">Norueguês</option>
            </select>
          </div>
          <div className="r-an">
            <svg viewBox="0 0 150 150" role="img" aria-label={ANEIS.map(([, l, x]) => l + ": " + x.length).join(", ")}>
              {arco(68, emDia.length, "ok")}{arco(53, aVencer.length, "warn")}{arco(38, vencidos.length, "bad")}
            </svg>
            <div><b>{perc(emDia.length)}</b><span>em dia</span></div>
          </div>
          <ul className="r-li">
            {ANEIS.map(([k, l, x]) => (
              <li key={k}><button type="button" disabled={!x.length} onClick={() => setJan({ t: l, cur: x })}><i className={"d-" + k} /><span>{l}</span><b>{x.length}</b><span className={"r-p " + k}>{perc(x.length)}</span></button></li>
            ))}
          </ul>
        </section>
  );
  let vagas = 8;
  const visiveis = barcos.map((b) => { const eq = b.eq.slice(0, vagas); vagas -= eq.length; return { ...b, eq, total: b.eq.length }; }).filter((b) => b.eq.length);
  const blNomes = (
    <section className="r-c r-nom" aria-labelledby="r-t5">
      <div className="r-h"><div><h2 id="r-t5">Quem está a bordo</h2><p>{pl(bordo.length, "pessoa", "pessoas") + " em " + pl(barcos.length, "barco", "barcos")}</p></div></div>
      <div className="r-nbs">
      {visiveis.map((b) => (
        <div className="r-nb" key={b.id}>
          <h3>{b.nome} <b>{b.total}</b></h3>
          <ul>
            {b.eq.map(({ p, z }) => (
              <li key={p.id}><button type="button" onClick={() => acoes.abrirPasta(p.id)}><span className="r-in">{iniciais(unesc(p.name))}</span><span><b>{unesc(p.name)}</b><small>{unesc(p.role)}</small></span><small>{z.k === "emb" ? "até " + fmt(z.fim).slice(0, 5) : ""}</small></button></li>
            ))}
          </ul>
        </div>
      ))}
      </div>
      {bordo.length ? null : <p className="empty">Ninguém a bordo hoje.</p>}
      {bordo.length > 8 ? <button type="button" className="r-ver" onClick={() => setJan({ t: "A bordo hoje", pes: bordo })}>Ver todos os {bordo.length}</button> : null}
    </section>
  );

  const INDS: Record<string, [string, ReactNode]> = {
    bordo: ["A bordo", kpi("r-dest", <IcAncora />, "A bordo hoje", bordo.length, dif(bordo.length, "bordo"), "", era("bordo"), { t: "A bordo hoje", pes: bordo })],
    folga: ["De folga", kpi("", <IcRelogio />, "De folga hoje", folga.length, dif(folga.length, "folga"), "", era("folga"), { t: "De folga hoje", pes: folga })],
    transl: ["Translado", kpi("", <IcBarco />, "Em translado ou stand-by", transl.length, dif(transl.length, "translado"), "", era("translado"), { t: "Em translado ou stand-by", pes: transl })],
    venc: ["Vencidos", kpi("", <IcCursos />, "Cursos e exames vencidos", todosVenc.length, vencBordo ? vencBordo + " a bordo" : todosVenc.length ? "em terra" : "em dia", vencBordo ? "bad" : todosVenc.length ? "warn" : "ok", todosVenc.length ? "precisam de renovação" : "nada a renovar", { t: "Cursos e exames vencidos", cur: todosVenc })],
  };
  const BLOCOS: Record<string, [string, ReactNode]> = {
    ind: ["Indicadores", null],
    mov: ["Embarques e projetos", blMov],
    ven: ["Vencimentos", blVen],
    urg: ["Resolver primeiro", blUrg(6)],
    nomes: ["Quem está a bordo", blNomes],
  };
  const arr = editar ? rasc : salvo;
  const ve = (id: string) => !arr.ocultos.includes(id);
  const inds = arr.inds.filter(ve), blocos = arr.blocos.filter((id) => ve(id) && (id !== "ind" || editar || inds.length));
  const larg = larguras(blocos, { ind: 3, mov: 2, urg: 2 });
  const ocultos = [...arr.blocos, ...arr.inds].filter((id) => !ve(id));
  const igualPadrao = JSON.stringify({ ...rasc, ocultos: [] }) === JSON.stringify(PADRAO) && !rasc.ocultos.length;
  const concluir = () => {
    setSalvo(rasc);
    setEditar(false);
    toast(salvarArranjo(rasc) ? "Seu Painel foi salvo." : "Este navegador não deixou salvar. O arranjo vale até fechar a página.");
  };

  return (
    <div className={"r-g" + (editar ? " p-ed" : "")} ref={raiz}>
      {editar ? (
        <div className="p-top" role="region" aria-label="Personalizar o Painel">
          <div>
            <b>Personalizar o Painel</b>
            <p>Arraste pela barra de cada bloco ou use as setas. O X oculta.</p>
          </div>
          <div className="p-ac">
            <button type="button" className="r-ver" disabled={igualPadrao} onClick={() => setRasc(PADRAO)}>Restaurar padrão</button>
            <button type="button" className="r-ver" onClick={() => setEditar(false)}>Cancelar</button>
            <button type="button" className="p-ok" onClick={concluir}>Salvar</button>
          </div>
          {ocultos.length ? (
            <div className="p-oc">
              <span>Ocultos:</span>
              {ocultos.map((id) => (
                <button type="button" key={id} aria-label={"Mostrar de novo: " + (BLOCOS[id] || INDS[id])[0]} onClick={() => setRasc((a) => ({ ...a, ocultos: a.ocultos.filter((x) => x !== id) }))}>+ {(BLOCOS[id] || INDS[id])[0]}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {editar ? null : <FaixaConclusao abrir={acoes.abrirConclusao} />}
      <div className="r-gd">
        {blocos.map((id) => (
          <div key={id} className={"r-b b-" + id + (arrastando === id ? " p-sol" : "")} data-ord={id} data-lista="blocos" style={{ gridColumn: "span " + larg[id] }}>
            {editar ? barra("blocos", id, BLOCOS[id][0], blocos) : null}
            {id === "ind" ? (
              <div className="r-ks" style={{ "--n": inds.length || 1 } as CSSProperties}>
                {inds.map((k) => (
                  <div key={k} className={"r-kw" + (arrastando === k ? " p-sol" : "")} data-ord={k} data-lista="inds">
                    {editar ? barra("inds", k, INDS[k][0], inds) : null}
                    <div className="p-in" inert={editar}>{INDS[k][1]}</div>
                  </div>
                ))}
                {inds.length ? null : <p className="empty">Todos os indicadores estão ocultos.</p>}
              </div>
            ) : <div className="p-in" inert={editar}>{BLOCOS[id][1]}</div>}
          </div>
        ))}
      </div>
      {blocos.length || editar ? null : <div className="r-c"><p className="empty">Todos os blocos estão ocultos. Use Personalizar, no rodapé do menu, para mostrar de novo.</p></div>}
      {fantasma}

      <Dialogo aberto={!!jan} aoFechar={() => setJan(null)} rotulo="r-tj" fecharFora className="panel dlg r-dlg">
        <div className="lhead"><h2 id="r-tj">{jan?.t}</h2><button type="button" className="bell" aria-label="Fechar" onClick={() => setJan(null)}><IcFechar /></button></div>
        {jan?.pes?.map(({ p, z }, i) => (
          <button type="button" className="r-lin" key={p.id + "-" + i} onClick={() => { setJan(null); acoes.abrirPasta(p.id); }}>
            <span><b>{unesc(p.name)}</b><small>{[unesc(p.role), unesc(nomeBarco(S, barcoDoDia(S, p, T)))].filter(Boolean).join(" · ")}</small></span>
            <span><ChipSituacao z={z} semBarco /><small>{subSituacao(z)}</small></span>
          </button>
        ))}
        {jan?.cur && (jan.t === "Resolver primeiro" ? jan.cur : [...jan.cur].sort((a, b) => a.valid - b.valid)).map((c) => {
          const e = estadoQualquer(c, T);
          return (
            <button type="button" className="r-lin" key={c.pid + "|" + c.name} onClick={() => { setJan(null); acoes.abrirCurso(c.pid + "|" + c.name, isAso(c) ? "a" : isNoruegues(c) ? "n" : "c"); }}>
              <span><b>{unesc(pessoa(S, c.pid)?.name ?? "—")}</b><small>{c.name}</small></span>
              <span><Chip k={e.k}>{e.t}</Chip><small>{fmt(c.valid)}</small></span>
            </button>
          );
        })}
        {jan && !(jan.pes || jan.cur || []).length ? <p className="empty">Ninguém nesta situação.</p> : null}
      </Dialogo>
    </div>
  );
}
