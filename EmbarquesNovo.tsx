/** Embarques: Escala (calendário ou lista), Equipe e Histórico numa tela só; o registro abre ao lado. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAcoes } from "../acoes";
import { Chip, ChipSituacao, subSituacao } from "../componentes/Comuns";
import { IcFechar } from "../componentes/Icones";
import { DATA_MAX, diaIso, fmt, toDay } from "../dominio/datas";
import { emPreAdmissao, nomeSetor, pendDocs, SETORES } from "../dominio/documentos";
import {
  barcoDoDia, dobraECorrecao, erroIda, erroNovoEmbarque, escalaLivre, etapasPeriodo, folgasNaoGozadas, idaDasDatas, nomeBarco, periodos, pessoa, podeDarDobra, previaRegistro, registrarEmbarque, SB_MAX, situacao, TI_PADRAO, TV_PADRAO,
  type Situacao,
} from "../dominio/escala";
import { grupoDe, type GrupoEquipe } from "../dominio/projetos";
import { compararNomes, iniciais, porNome, unesc } from "../dominio/texto";
import type { Estado, Pessoa } from "../dominio/tipos";
import { isAso } from "../dominio/validade";
import { loja, perfil, T, toast, useEstado } from "../loja";
import { Historico } from "./Embarques";

const pl = (n: number, um: string, varios: string) => n + " " + (n === 1 ? um : varios);
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const dm = (d: number) => fmt(d).slice(0, 5);
const quando = (d: number) => (d === T ? "hoje" : d === T + 1 ? "amanhã" : d < T ? "há " + pl(T - d, "dia", "dias") : "em " + (d - T) + " dias");
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

interface Item {
  p: Pessoa;
  z: Situacao;
}
/** Dia em que a pessoa fica livre para embarcar (fim da folga, também para quem ainda está a bordo, ou das férias), e se já tem o próximo registrado. */
function livreEm({ z }: Item): { fim: number | null; proximo: number | null; bordo: number | null } {
  const e = z.k === "none" || z.k === "ferias" ? null : z.c.e;
  const proximo = z.k === "folga" || z.k === "aguardando" || z.k === "compensa" ? (Number.isFinite(z.proximo) ? z.proximo : null) : z.k === "standby" || (z.k === "translado" && z.sentido === "ida") ? z.embarque : (z.k === "emb" || z.k === "translado") && Number.isFinite(z.c.next) ? z.c.next : null;
  const bordo = z.k === "emb" ? z.fim : z.k === "translado" && z.sentido === "volta" ? (e as { volta: number }).volta : null;
  const fim = z.k === "ferias" || z.k === "compensa" ? z.fim : (z.k === "folga" || bordo != null) && e ? Math.max(e.folgaFim, e.volta) : null;
  return { fim, proximo, bordo };
}
/** Cursos e exames que não cobrem o embarque: vencidos no dia do embarque ou que vencem até o desembarque. */
function validades(S: Estado, p: Pessoa, ini: number, fim: number) {
  const l = S.courses.filter((c) => c.pid == p.id && c.valid <= fim && !(isAso(c) && emPreAdmissao(p))).sort((a, b) => a.valid - b.valid);
  return { venc: l.filter((c) => c.valid < ini), vence: l.filter((c) => c.valid >= ini) };
}

type Aba = "escala" | "equipe" | "hist";
type Painel = { t: "reg"; pids: number[] } | { t: "pes"; pid: number } | null;
const DIAS = 63;

export function EmbarquesNovo({ oculto, abaIni, pedido, limparPedido }: { oculto: boolean; abaIni: "escala" | "equipe"; pedido: boolean; limparPedido: () => void }) {
  const S = useEstado();
  const { abrirColab, abrirPasta, abrirDobra } = useAcoes();
  const [aba, setAba] = useState<Aba>(abaIni);
  const [st, setSt] = useState("");
  const [vista, setVista] = useState<"cal" | "lista">("cal");
  const [desl, setDesl] = useState(0);
  const [grupo, setGrupo] = useState<GrupoEquipe | "">("");
  const [pn, setPn] = useState<Painel>(null);
  const caixa = useRef<HTMLElement>(null);
  useEffect(() => { if (!oculto) setAba(abaIni); }, [abaIni, oculto]);
  // vindo do Painel pelo botão "Registrar embarque", já abre o registro
  useEffect(() => {
    if (!pedido || oculto) return;
    setPn({ t: "reg", pids: [] });
    limparPedido();
  }, [pedido, oculto, limparPedido]);
  const fechar = useCallback(() => setPn(null), []);
  const aberto = !!pn && !oculto;
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) fechar(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [aberto, fechar]);
  const chave = pn ? pn.t + (pn.t === "pes" ? pn.pid : pn.pids.join()) : "";
  useEffect(() => { caixa.current?.scrollTo(0, 0); }, [chave]);
  if (oculto) return null;

  const todos: Item[] = porNome(S.people).filter((p) => p.embark != null || escalaLivre(p)).map((p) => ({ p, z: situacao(S, p, T) }));
  const equipe = todos.filter((x) => !st || x.p.setor === st);
  const registrar = (pids: number[] = []) => setPn({ t: "reg", pids });
  const ver = (pid: number) => setPn((a) => (a?.t === "pes" && a.pid === pid ? null : { t: "pes", pid }));
  const pesAb = pn?.t === "pes" ? pn.pid : null;

  /* ---------- quem precisa de próximo embarque ---------- */
  const semProx = equipe
    .map((x) => ({ ...x, l: livreEm(x) }))
    .filter((x) => x.l.proximo == null && x.l.bordo == null && !x.p.inativo && (x.z.k === "aguardando" || x.z.k === "none" || (x.l.fim != null && x.l.fim - T <= 30)))
    .sort((a, b) => (a.l.fim ?? 0) - (b.l.fim ?? 0) || compararNomes(a.p.name, b.p.name));

  /* ---------- calendário ---------- */
  const INI = T - 14 + desl, FIM = INI + DIAS - 1;
  const pct = (d: number) => ((d - INI) / DIAS) * 100;
  const pers = equipe.map((x) => ({ ...x, l: periodos(x.p, S.hist).sort((a, b) => a.ini - b.ini).map((q) => ({ q, e: etapasPeriodo(q) })) }));
  const barra = (a: number, b: number, k: string, t: string, key: string) => {
    const i = Math.max(a, INI), f = Math.min(b, FIM);
    return f < i ? null : <i key={key} className={"e-b g-" + k + (a < INI ? " ca" : "") + (b > FIM ? " cb" : "")} style={{ left: pct(i) + "%", width: ((f - i + 1) / DIAS) * 100 + "%" }} title={t}><span>{t}</span></i>;
  };
  const aBordo = todos.flatMap((x) => periodos(x.p, S.hist).map((q) => ({ b: q.boat, e: etapasPeriodo(q) })));
  /** Primeiro dia, de hoje em diante, em que o barco fica sem ninguém a bordo. */
  const vazio = (bid: number) => {
    const l = aBordo.filter((x) => x.b == bid);
    for (let d = T; d <= T + 120; d++) if (!l.some((x) => d >= x.e.ini && d <= x.e.ultimoBordo)) return d;
    return null;
  };
  const barcos = [...porNome(S.boats).map((b) => ({ id: b.id as number | null, nome: unesc(b.name) })), { id: null, nome: "Sem barco definido" }]
    .map((b) => {
      const doBarco = (x: number | null | undefined) => (b.id == null ? !S.boats.some((y) => y.id == x) : x == b.id);
      const linhas = pers.map((x) => ({ ...x, l: x.l.filter((y, i) => doBarco(y.q.boat) && y.e.ida <= FIM && (y.e.volta >= INI || (!y.q.livre && y.e.folgaFim >= INI && !(x.l[i + 1] && x.l[i + 1].e.ida <= FIM && x.l[i + 1].q.boat != y.q.boat)))) })).filter((x) => x.l.length)
        .sort((a, c) => a.l[a.l.length - 1].e.ini - c.l[c.l.length - 1].e.ini);
      return { ...b, linhas, hoje: b.id == null ? 0 : aBordo.filter((x) => x.b == b.id && T >= x.e.ini && T <= x.e.ultimoBordo).length, vz: b.id == null ? null : vazio(b.id) };
    })
    .filter((b) => b.linhas.length || (b.id != null && !st));
  const marcas = Array.from({ length: 9 }, (_, i) => INI + i * 7);

  /* ---------- lista por data ---------- */
  const movs = pers
    .flatMap((x) => x.l.flatMap((y) => [
      { d: y.e.ini, o: "Embarca", k: "bordo", x, y },
      { d: y.e.ultimoBordo, o: "Desembarca", k: "sai", x, y },
      ...(y.q.livre ? [] : [{ d: y.e.folgaFim, o: "Termina a folga", k: "folga", x, y }]),
    ]))
    .filter((m) => m.d >= T && m.d <= T + 90)
    .sort((a, b) => a.d - b.d || compararNomes(a.x.p.name, b.x.p.name));
  const semana = (d: number) => (d - T < 7 ? "Próximos 7 dias" : d - T < 30 ? "Até 30 dias" : "De 31 a 90 dias");

  /* ---------- equipe ---------- */
  const SIT: [GrupoEquipe, string][] = [["bordo", "A bordo"], ["translado", "Translado ou stand-by"], ["folga", "De folga"], ["aguardando", "Aguardando"], ["ferias", "Férias"], ["semEscala", "Sem embarque"]];
  const cont = (g: GrupoEquipe) => equipe.filter((x) => grupoDe(x.z) === g).length;
  const gEf = grupo && cont(grupo) ? grupo : "";
  const lin = equipe.filter((x) => !gEf || grupoDe(x.z) === gEf);

  return (
    <div className={"k e" + (pn ? " k-ab" : "")}>
      <div className="k-topo e-topo">
        <div className="r-ab" role="tablist" aria-label="Embarques">
          {([["escala", "Escala"], ["equipe", "Equipe"], ["hist", "Histórico"]] as [Aba, string][]).map(([k, t]) => (
            <button type="button" role="tab" key={k} id={"e-ab-" + k} aria-selected={aba === k} aria-pressed={aba === k} onClick={() => setAba(k)}>{t}</button>
          ))}
        </div>
        {aba === "hist" ? <span /> : (
          <select id="e-setor" aria-label="Setor" value={st} onChange={(e) => setSt(e.target.value)}>
            <option value="">Todos os setores</option>
            {Object.entries(SETORES).filter(([k]) => todos.some((x) => x.p.setor === k)).map(([k, s]) => <option key={k} value={k}>{s.nome}</option>)}
          </select>
        )}
        <button type="button" className="k-novo" onClick={() => registrar()}>Registrar embarque</button>
      </div>

      <div className="k-2">
        {aba === "hist" ? (
          <div className="e-hist"><Historico oculto={false} /></div>
        ) : aba === "equipe" ? (
          <section className="k-l" aria-label="Equipe">
            <div className="k-fil e-fil" role="group" aria-label="Situação">
              <button type="button" aria-pressed={!gEf} onClick={() => setGrupo("")}>Todos<em>{equipe.length}</em></button>
              {SIT.filter(([g]) => cont(g)).map(([g, t]) => <button type="button" key={g} aria-pressed={gEf === g} onClick={() => setGrupo(g)}>{t}<em>{cont(g)}</em></button>)}
            </div>
            <div className="k-rol">
              {lin.map((x) => {
                const { p, z } = x, c = z.k === "none" || z.k === "ferias" ? null : z.c, l = livreEm(x);
                const dia = c && (z.k === "emb" || (z.k === "folga" && c.pos > 0)) ? "Dia " + c.day + " de " + c.L + (z.k === "emb" && c.dobra ? ", com dobra de " + c.dobra : "") : "";
                return (
                  <button type="button" className="k-i e-i" key={p.id} aria-expanded={pesAb === p.id} onClick={() => ver(p.id)}>
                    <span className="k-av">{iniciais(unesc(p.name))}</span>
                    <span className="k-nm"><b>{unesc(p.name)}</b><small>{unesc(p.role)}</small></span>
                    <span className="k-st"><ChipSituacao z={z} /><small>{subSituacao(z)}</small></span>
                    <span className="e-ci">{c && dia ? <><span className="k-bar"><i className="ok" style={{ width: Math.min(100, (c.day / c.L) * 100) + "%" }} /></span><small>{dia}</small></> : null}</span>
                    <span className="k-pr">{l.proximo != null ? <><b>{fmt(l.proximo)}</b><small>próximo embarque</small></> : l.bordo == null ? <em className="r-p k-90">Sem próximo</em> : null}</span>
                  </button>
                );
              })}
              {lin.length ? null : <p className="empty">Ninguém com escala neste setor.</p>}
            </div>
          </section>
        ) : (
          <section className="k-l" aria-label="Escala">
            <div className="k-lh e-lh">
              {vista === "cal" ? (
                <div className="e-nav">
                  <button type="button" className="bell" aria-label="Quatro semanas antes" onClick={() => setDesl((d) => d - 28)}>‹</button>
                  <button type="button" className="r-ver" disabled={!desl} onClick={() => setDesl(0)}>Hoje</button>
                  <button type="button" className="bell" aria-label="Quatro semanas depois" onClick={() => setDesl((d) => d + 28)}>›</button>
                  <h2>{dm(INI) + " a " + fmt(FIM)}</h2>
                </div>
              ) : <h2>Próximos 90 dias</h2>}
              <div className="r-ab" role="group" aria-label="Modo de ver">
                <button type="button" aria-pressed={vista === "cal"} onClick={() => setVista("cal")}>Calendário</button>
                <button type="button" aria-pressed={vista === "lista"} onClick={() => setVista("lista")}>Lista</button>
              </div>
            </div>
            <div className="k-rol e-rol">
              {semProx.length ? (
                <div className="e-sem">
                  <h3>Precisam do próximo embarque<em>{semProx.length}</em></h3>
                  <ul>
                    {semProx.map(({ p, z, l }) => (
                      <li key={p.id}><button type="button" aria-label={"Registrar embarque de " + unesc(p.name)} onClick={() => registrar([p.id])}><span className="k-av">{iniciais(unesc(p.name))}</span><span><b>{unesc(p.name)}</b><small>{z.k === "aguardando" ? "livre desde " + dm(z.desde) : l.fim != null ? (z.k === "ferias" ? "férias até " : "folga até ") + dm(l.fim) : "sem embarque ainda"}</small></span></button></li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {vista === "cal" ? (
                <div className="e-cal">
                  <div className="e-l e-eixo" aria-hidden="true"><span className="e-leg"><i className="g-translado" />Translado<i className="g-dobra" />Dobra</span><div>{marcas.map((d) => <em key={d} className={d === T ? "hoje" : ""} style={{ left: pct(d) + "%" }}>{d === T ? "Hoje" : dm(d)}</em>)}{T >= INI && T <= FIM && !marcas.includes(T) ? <em className="hoje" style={{ left: pct(T) + "%" }}>Hoje</em> : null}</div></div>
                  {barcos.map((b) => (
                    <div key={b.id ?? "x"} className="e-bc">
                      <h3>
                        {b.nome}{b.id != null ? <small>{b.hoje ? pl(b.hoje, "pessoa a bordo", "pessoas a bordo") : "ninguém a bordo hoje"}</small> : null}
                        {b.vz != null && b.vz > T ? <span className={"r-p " + (b.vz - T <= 30 ? "warn" : "")}>{"Vazio a partir de " + dm(b.vz)}</span> : null}
                      </h3>
                      {b.linhas.map(({ p, l }) => (
                        <button type="button" className="e-l" key={p.id} aria-expanded={pesAb === p.id} onClick={() => ver(p.id)}>
                          <span className="k-nm"><b>{unesc(p.name)}</b><small>{unesc(p.role)}</small></span>
                          <div className="e-tr">
                            {marcas.map((d) => <u key={d} style={{ left: pct(d) + "%" }} />)}
                            {T >= INI && T <= FIM ? <u className="hoje" style={{ left: pct(T) + "%" }} /> : null}
                            {l.flatMap(({ q, e }) => {
                              const fb = e.ini + q.dias - 1;
                              return [
                                q.livre ? null : barra(e.folgaIni, e.folgaFim, "folga", "Folga até " + dm(e.folgaFim), q.ini + "f"),
                                barra(e.ida, e.ini - 1, "translado", e.ini - e.ida > 1 ? "Translado e stand-by" : "Translado", q.ini + "i"),
                                barra(e.ini, q.dobra ? fb : e.ultimoBordo, "bordo", q.dobra ? "A bordo" : "A bordo até " + dm(e.ultimoBordo), q.ini + "b"),
                                q.dobra ? barra(fb + 1, e.ultimoBordo, "dobra", "Dobra até " + dm(e.ultimoBordo), q.ini + "d") : null,
                                e.volta > e.ultimoBordo ? barra(e.ultimoBordo + 1, e.volta, "translado", "Translado de volta", q.ini + "v") : null,
                              ];
                            })}
                            {p.fIni != null && p.fFim != null ? barra(p.fIni, p.fFim, "ferias", "Férias até " + dm(p.fFim), "fe") : null}
                          </div>
                        </button>
                      ))}
                      {b.linhas.length ? null : <p className="e-nin">Ninguém escalado neste período.</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="e-li">
                  {movs.map((m, i) => {
                    const v = m.k === "bordo" ? validades(S, m.x.p, m.y.e.ini, m.y.e.ultimoBordo) : null;
                    return (
                      <li key={i}>
                        {!i || semana(movs[i - 1].d) !== semana(m.d) ? <h3>{semana(m.d)}</h3> : null}
                        <button type="button" className={"m-" + m.k} aria-expanded={pesAb === m.x.p.id} onClick={() => ver(m.x.p.id)}>
                          <span className="r-dt"><b>{fmt(m.d).slice(0, 2)}</b>{MES[+fmt(m.d).slice(3, 5) - 1]}</span>
                          <span className="k-nm"><b>{unesc(m.x.p.name)}</b><small>{unesc(m.x.p.role)}</small></span>
                          <span><b>{m.o}</b><small>{[m.k === "folga" ? "" : unesc(nomeBarco(S, m.y.q.boat ?? undefined)), quando(m.d)].filter(Boolean).join(", ")}</small></span>
                          <span className="k-pr">{v?.venc.length ? <em className="r-p bad">{pl(v.venc.length, "vencido", "vencidos")}</em> : v?.vence.length ? <em className="r-p warn">{v.vence.length + " a vencer"}</em> : v ? <em className="r-p ok">Em dia</em> : null}</span>
                        </button>
                      </li>
                    );
                  })}
                  {movs.length ? null : <p className="empty">Nenhuma movimentação registrada.</p>}
                </ul>
              )}
            </div>
          </section>
        )}

        {pn ? (
          <section className="k-r" ref={caixa} aria-label={pn.t === "reg" ? "Registrar embarque" : "Embarques do colaborador"}>
            <button type="button" className="k-vol" onClick={fechar}>‹ Voltar</button>
            <button type="button" className="bell k-x" aria-label="Fechar" onClick={fechar}><IcFechar /></button>
            {pn.t === "reg" ? <Registro key={chave} S={S} todos={todos} ini={pn.pids} fechar={fechar} /> : <DaPessoa S={S} pid={pn.pid} registrar={() => registrar([pn.pid])} dobra={() => abrirDobra(pn.pid)} ficha={() => abrirColab(pn.pid)} pasta={() => abrirPasta(pn.pid)} />}
          </section>
        ) : null}
      </div>
    </div>
  );
}

function DaPessoa({ S, pid, registrar, dobra, ficha, pasta }: { S: Estado; pid: number; registrar: () => void; dobra: () => void; ficha: () => void; pasta: () => void }) {
  const p = pessoa(S, pid);
  if (!p) return <p className="empty">Colaborador não encontrado.</p>;
  const z = situacao(S, p, T), l = livreEm({ p, z }), c = z.k === "none" || z.k === "ferias" ? null : z.c;
  const ps = periodos(p, S.hist).sort((a, b) => b.ini - a.ini);
  return (
    <>
      <div className="k-rh">
        <span className="k-av g">{iniciais(unesc(p.name))}</span>
        <div><h2>{unesc(p.name)}</h2><p>{unesc(p.role)}</p><p>{nomeSetor(p.setor)}</p></div>
      </div>
      <div className="k-ac">
        {l.bordo == null && l.proximo == null ? <button type="button" className="k-ed" onClick={registrar}>Registrar embarque</button> : c && podeDarDobra(c) && (perfil.corrigeEmbarques || !dobraECorrecao(p, T, S.hist)) ? <button type="button" className="k-ed" onClick={dobra}>Registrar dobra</button> : null}
        {l.bordo != null && l.proximo == null ? <button type="button" className="r-ver" onClick={registrar}>Próximo embarque</button> : null}
        <button type="button" className="r-ver" onClick={ficha}>Editar ficha</button>
        <button type="button" className="r-ver" onClick={pasta}>Pasta</button>
      </div>
      <div className="k-on">
        <div><small>Situação</small><ChipSituacao z={z} semBarco /></div>
        <div><small>Barco</small><b>{unesc(nomeBarco(S, barcoDoDia(S, p, T))) || "A definir"}</b></div>
        <div><small>Previsão</small><b>{subSituacao(z).replace(/^(.)/, (x) => x.toUpperCase()) || "Sem data"}</b></div>
      </div>
      <div className="k-b">
        <h3>Embarques <span>{ps.length || ""}</span></h3>
        <ul className="e-ps">
          {ps.map((x) => {
            const e = etapasPeriodo(x);
            return (
              <li key={x.ini}>
                <span><b>{fmt(e.ini) + " a " + fmt(e.ultimoBordo)}</b><small>{[unesc(nomeBarco(S, x.boat ?? undefined)) || "Sem barco", pl(x.dias + x.dobra, "dia", "dias") + (x.dobra ? ", com " + x.dobra + " de dobra" : "")].join(" · ")}</small></span>
                <Chip k={e.ini > T ? "warn" : e.ultimoBordo >= T ? "sea" : "off"}>{e.ini > T ? "Agendado" : e.ultimoBordo >= T ? "A bordo" : "Concluído"}</Chip>
              </li>
            );
          })}
        </ul>
        {ps.length ? <p className="k-ok">Para corrigir datas, abra Editar ficha, na aba Embarques.</p> : <p className="k-ok">Nenhum embarque registrado.</p>}
      </div>
    </>
  );
}

function Registro({ S, todos, ini, fechar }: { S: Estado; todos: Item[]; ini: number[]; fechar: () => void }) {
  const [sel, setSel] = useState<number[]>(ini);
  const [escolhendo, setEscolhendo] = useState(!ini.length);
  const [busca, setBusca] = useState("");
  const [bar, setBar] = useState<string | null>(null);
  const [data, setData] = useState<string | null>(null);
  const [ida, setIda] = useState<string | null>(null);
  const [sbTxt, setSbTxt] = useState("0");
  const [diasTxt, setDiasTxt] = useState("");

  // quem já tem o próximo registrado não entra; quem está a bordo entra, com a data sugerida para depois da folga
  const cand = todos.filter((x) => !x.p.inativo).map((x) => {
    const l = livreEm(x);
    const nao = l.proximo != null ? "já embarca em " + dm(l.proximo) : "";
    const sub = nao || (l.bordo != null ? "a bordo até " + dm(l.bordo) : x.z.k === "aguardando" ? "livre desde " + dm(x.z.desde) : l.fim != null ? (x.z.k === "ferias" ? "férias até " : "folga até ") + dm(l.fim) : "sem embarque ainda");
    return { ...x, l, nao, sub, ord: nao ? 2 : x.z.k === "aguardando" || x.z.k === "none" ? 0 : 1 };
  }).sort((a, b) => a.ord - b.ord || (a.l.fim ?? 0) - (b.l.fim ?? 0) || compararNomes(a.p.name, b.p.name));
  const q = semAcento(busca.trim());
  const lista = cand.filter((x) => semAcento(unesc(x.p.name + " " + x.p.role)).includes(q));
  const gente = cand.filter((x) => sel.includes(x.p.id) && !x.nao);

  const sb = sbTxt.trim() === "" ? 0 : Number(sbTxt), sbOk = Number.isInteger(sb) && sb >= 0 && sb <= SB_MAX ? sb : 0;
  // sugestão: translado no dia seguinte ao fim da folga (ou das férias) de quem fica livre por último
  const livre = Math.max(T, ...gente.map((x) => x.l.fim ?? T));
  const sug = livre + 1 + TI_PADRAO + sbOk;
  const d = data ? toDay(data) : sug;
  const dOk = Number.isFinite(d);
  const ti = idaDasDatas(d, ida ? toDay(ida) : d - sbOk - TI_PADRAO, sb);
  const erroTr = dOk ? erroIda(ti, sb) : "Informe a data de embarque.";
  const barEf = bar ?? (gente[0] && S.boats.some((b) => b.id == gente[0].p.boat) ? String(gente[0].p.boat) : "");
  const temLivre = gente.some((x) => escalaLivre(x.p)), diasLivre = parseInt(diasTxt) || 0;
  const dias = (p: Pessoa) => (escalaLivre(p) ? Math.max(1, diasLivre) : p.base || 42);

  const linhas = erroTr ? [] : gente.map((x) => {
    const n = dias(x.p), lv = escalaLivre(x.p), r = previaRegistro(d, n, ti, TV_PADRAO, sbOk, lv);
    const erro = erroNovoEmbarque(S, x.p.id, d, n, ti, TV_PADRAO, sbOk);
    const ng = erro ? undefined : folgasNaoGozadas(x.p, (S.hist || []).filter((h) => !(h.pid === x.p.id && h.ini === d)).concat([{ pid: x.p.id, ini: d, dias: n, ti, tv: TV_PADRAO, sb: sbOk }])).find((y) => y.convocacao === d);
    const v = validades(S, x.p, d, r.ultimoBordo), falta = pendDocs(x.p).length;
    const ferias = x.p.fIni != null && x.p.fFim != null && x.p.fIni <= r.ultimoBordo && x.p.fFim >= r.ida;
    return { ...x, n, lv, r, erro, ng, v, falta, ferias };
  });
  const faltaDias = temLivre && (diasLivre < 1 || diasLivre > 120);
  const trava = !gente.length ? "Escolha quem vai embarcar." : erroTr || (faltaDias ? "Informe os dias a bordo dos geólogos (de 1 a 120)." : linhas.find((x) => x.erro)?.erro || "");

  const salvar = () => {
    if (trava) {
      toast(trava);
      return;
    }
    loja.mutar((E) => gente.forEach((x) => registrarEmbarque(E, x.p.id, d, dias(x.p), barEf ? +barEf : null, ti, TV_PADRAO, sbOk)));
    toast(gente.length === 1 ? "Embarque de " + unesc(gente[0].p.name) + " registrado para " + fmt(d) + "." : gente.length + " embarques registrados para " + fmt(d) + ".");
    fechar();
  };
  const trocar = (id: number) => { setSel((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); setData(null); setIda(null); };

  return (
    <div className="e-reg">
      <h2>Registrar embarque</h2>
      <div className="k-b">
        <h3>Quem embarca <span>{gente.length || ""}</span></h3>
        {gente.length ? (
          <ul className="e-sel">{gente.map((x) => <li key={x.p.id}>{unesc(x.p.name)}<button type="button" aria-label={"Tirar " + unesc(x.p.name)} onClick={() => trocar(x.p.id)}>×</button></li>)}</ul>
        ) : null}
        {escolhendo || !gente.length ? (
          <>
            <input type="search" id="e-busca" aria-label="Buscar pessoa" placeholder="Buscar pessoa" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <ul className="e-cand">
              {lista.map((x) => (
                <li key={x.p.id}>
                  <label className={x.nao ? "nao" : ""}>
                    <input type="checkbox" checked={!x.nao && sel.includes(x.p.id)} disabled={!!x.nao} onChange={() => trocar(x.p.id)} />
                    <span><b>{unesc(x.p.name)}</b><small>{x.sub}</small></span>
                  </label>
                </li>
              ))}
              {lista.length ? null : <li><p className="k-ok">Ninguém encontrado.</p></li>}
            </ul>
            {gente.length ? <button type="button" className="k-lk" onClick={() => setEscolhendo(false)}>Pronto</button> : null}
          </>
        ) : <button type="button" className="k-lk" onClick={() => setEscolhendo(true)}>Adicionar mais pessoas</button>}
      </div>

      <div className="k-b e-cp">
        <label>Barco
          <select id="e-barco" value={barEf} onChange={(e) => setBar(e.target.value)}>
            <option value="">Sem barco definido</option>
            {porNome(S.boats).map((b) => <option key={b.id} value={b.id}>{unesc(b.name)}</option>)}
          </select>
        </label>
        <label>Data de embarque
          <input type="date" id="e-data" max={DATA_MAX} value={data ?? diaIso(sug)} onChange={(e) => { setData(e.target.value); setIda(null); }} />
        </label>
        {temLivre ? <label>Dias a bordo (geólogos)<input type="number" id="e-dias" min="1" max="120" placeholder="Ex.: 21" value={diasTxt} onChange={(e) => setDiasTxt(e.target.value)} /></label> : null}
        {gente.length && data == null ? <p className="k-ok">{livre > T ? "Data sugerida pelo fim da folga ou das férias, em " + dm(livre) + "." : "Data mais próxima possível, com um dia de translado."}</p> : null}
        <details>
          <summary>Translado e stand-by</summary>
          <label>Translado de ida<input type="date" id="e-ida" max={DATA_MAX} value={ida ?? (dOk ? diaIso(d - sbOk - TI_PADRAO) : "")} onChange={(e) => setIda(e.target.value)} /></label>
          <label>Stand-by (dias)<input type="number" id="e-sb" min="0" max={SB_MAX} value={sbTxt} onChange={(e) => { setSbTxt(e.target.value); setIda(null); }} /></label>
        </details>
      </div>
      {erroTr && gente.length ? <p className="k-al">{erroTr}</p> : null}

      {linhas.length ? (
        <div className="k-b">
          <h3>Como fica</h3>
          <ul className="e-pv">
            {linhas.map((x) => {
              const av: [string, string][] = [];
              if (x.erro) av.push(["bad", x.erro]);
              if (x.v.venc.length) av.push(["bad", (x.v.venc.length === 1 ? "Vencido no embarque: " : "Vencidos no embarque: ") + x.v.venc.map((c) => c.name).join(", ") + "."]);
              if (x.v.vence.length) av.push(["warn", (x.v.vence.length === 1 ? "Vence a bordo: " : "Vencem a bordo: ") + x.v.vence.map((c) => c.name + " (" + dm(c.valid) + ")").join(", ") + "."]);
              if (x.falta) av.push(["warn", x.falta === 1 ? "Falta 1 documento na ficha." : "Faltam " + x.falta + " documentos na ficha."]);
              if (x.ferias) av.push(["warn", "O período pega as férias (" + dm(x.p.fIni as number) + " a " + dm(x.p.fFim as number) + ")."]);
              if (x.ng) av.push(["warn", "Embarca antes do fim da folga: " + pl(x.ng.dias, "dia vai", "dias vão") + " para o saldo a compensar."]);
              return (
                <li key={x.p.id}>
                  <b>{unesc(x.p.name)}</b>
                  <div className="e-pb" aria-hidden="true"><i className="g-translado" style={{ flex: Math.max(3, x.r.inicio - x.r.ida) }} /><i className="g-bordo" style={{ flex: x.n }} />{x.lv ? null : <i className="g-folga" style={{ flex: x.n }} />}</div>
                  <small>{"A bordo de " + dm(x.r.inicio) + " a " + dm(x.r.ultimoBordo) + " (" + pl(x.n, "dia", "dias") + ")" + (x.lv ? "" : ", folga até " + dm(x.r.ultimoFolga))}</small>
                  {av.map(([k, t]) => <p key={t} className={"e-av " + k}>{t}</p>)}
                  {av.length ? null : <p className="e-av ok">Cursos, exames e documentos em dia.</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <div className="e-sv"><button type="button" className="k-ed" id="e-salvar" onClick={salvar}>{gente.length > 1 ? "Registrar " + gente.length + " embarques" : "Registrar embarque"}</button></div>
    </div>
  );
}
