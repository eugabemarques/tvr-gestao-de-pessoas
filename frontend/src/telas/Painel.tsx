/** Painel: cartões de resumo e listagem do cartão escolhido. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Chip, ChipSituacao, subSituacao } from "../componentes/Comuns";
import { nomeSetor } from "../dominio/documentos";
import { fmt } from "../dominio/datas";
import { fmtProximo, nomeBarco, pessoa } from "../dominio/escala";
import { equipeDoProjeto, grupoDe, projetosAtivos, resumoEquipe, type GrupoEquipe } from "../dominio/projetos";
import { iniciais, unesc } from "../dominio/texto";
import { estadoQualquer, gruposPainel, type ChavePainel } from "../dominio/validade";
import { T, useEstado } from "../loja";

export function Painel({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const [sel, setSel] = useState<ChavePainel | null>(null);
  // projeto escolhido no cartão "Projetos ativos"
  const [proj, setProj] = useState<number | null>(null);
  // grupo da equipe mostrado na lista (a bordo, translado ou stand-by, folga...)
  const [grupo, setGrupo] = useState<GrupoEquipe>("bordo");
  const lista = useRef<HTMLElement>(null);
  const { pessoas, cursos } = gruposPainel(S, T);
  const ativos = projetosAtivos(S);
  const qtd = (k: ChavePainel) => (k === "proj" ? ativos.length : k in pessoas ? pessoas[k as keyof typeof pessoas][1].length : cursos[k as keyof typeof cursos][1].length);

  const escolher = (k: ChavePainel) => setSel((s) => (s === k ? null : k));
  useEffect(() => {
    if (!sel || !lista.current) return;
    const r = lista.current.getBoundingClientRect();
    if (r.bottom > innerHeight)
      lista.current.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }, [sel]);

  const card = (k: ChavePainel, l: string, cls: string, style?: CSSProperties) => (
    <button key={k} type="button" className={"card " + cls + (sel === k ? " on" : "")} style={style} data-sel={k} aria-pressed={sel === k} onClick={() => escolher(k)}>
      <span>{l}</span>
      <b>{qtd(k)}</b>
    </button>
  );
  // cartões de pendência: só aparecem os que têm alguma (o painel fica mais limpo)
  const PENDENCIAS: [ChavePainel, string, string][] = [
    ["cv", "Curso vencido", "bad"],
    ["c60", "Vencem em 60 dias", "warn"],
    ["c90", "Vencem em 90 dias", "warn"],
    ["av", "ASOs vencidos", "bad"],
    ["aa", "ASOs a vencer", "warn"],
    ["nv", "Norueguês vencido", "bad"],
    ["na", "Norueguês a vencer", "warn"],
  ];
  const pendentes = PENDENCIAS.filter(([k]) => qtd(k) > 0);
  // translado/stand-by: como as pendências, o cartão só aparece quando há alguém nessa situação hoje
  const comTranslado = qtd("tr") > 0;
  // aguardando embarque: também só aparece quando há alguém (o RH precisa registrar o próximo embarque)
  const comAguardando = qtd("ag") > 0;
  // o cartão aberto zerou (ex.: curso renovado, translado terminou): fecha a lista
  if (sel && (sel === "tr" || sel === "ag" || PENDENCIAS.some(([k]) => k === sel)) && qtd(sel) === 0) setSel(null);

  let titulo = "Listagem",
    corpo: ReactNode = null;
  if (sel === "proj") {
    // sem escolha, abre no primeiro projeto ativo (ordem alfabética)
    const pr = ativos.find((p) => p.id === proj) || ativos[0] || null;
    const eq = pr ? equipeDoProjeto(S, pr, T) : [];
    const rs = resumoEquipe(eq);
    // números do projeto: os de férias e sem escala só aparecem quando há alguém
    const nums: [string, number, string, GrupoEquipe][] = [
      ["A bordo", rs.bordo, "sea", "bordo"],
      ["Translado ou stand-by", rs.translado, "warn", "translado"],
      ["De folga", rs.folga, "ok", "folga"],
      ...(rs.aguardando ? [["Aguardando embarque", rs.aguardando, "warn", "aguardando"] as [string, number, string, GrupoEquipe]] : []),
      ...(rs.ferias ? [["De férias", rs.ferias, "vac", "ferias"] as [string, number, string, GrupoEquipe]] : []),
      ...(rs.semEscala ? [["Sem escala", rs.semEscala, "none", "semEscala"] as [string, number, string, GrupoEquipe]] : []),
    ];
    // a lista mostra um grupo por vez; se o escolhido estiver vazio, abre no primeiro com alguém
    const gEf = rs[grupo] ? grupo : nums.find((x) => x[1])?.[3] || "bordo";
    const doGrupo = eq.filter((x) => grupoDe(x.z) === gEf);
    const rotuloG = nums.find((x) => x[3] === gEf)?.[0] || "";
    titulo = "Projetos ativos (" + ativos.length + ")";
    corpo = !ativos.length ? (
      <p className="empty">Nenhum projeto ativo. Cadastre os projetos na tela Projetos.</p>
    ) : (
      <div className="pjwrap">
        <nav className="pjnav" aria-label="Projetos ativos">
          {ativos.map((p) => {
            const n = equipeDoProjeto(S, p, T).length;
            return (
              <button key={p.id} type="button" className={"pjb" + (pr?.id === p.id ? " on" : "")} data-pj={p.id} aria-current={pr?.id === p.id ? "true" : undefined} onClick={() => setProj(p.id)}>
                <span className="pjtx">
                  <b>{unesc(p.name)}</b>
                  <span>{nomeSetor(p.setor)}</span>
                </span>
                <span className="pjn" aria-label={n + (n === 1 ? " colaborador" : " colaboradores")}>
                  {n}
                </span>
              </button>
            );
          })}
        </nav>
        {pr ? (
          <div className="pjdet">
            <div className="pjhead">
              <h3>{unesc(pr.name)}</h3>
              <span className="mute">{nomeSetor(pr.setor) + " · " + eq.length + (eq.length === 1 ? " colaborador" : " colaboradores")}</span>
            </div>
            {!eq.length ? (
              <p className="empty">Ninguém neste projeto ainda. Escolha o projeto na ficha do colaborador (Dados pessoais).</p>
            ) : (
              <>
                <div className="pjstats" role="group" aria-label="Mostrar na lista">
                  {nums.map(([l, n, k, g]) => (
                    <button key={l} type="button" className={"pjst k-" + k + (g === gEf ? " on" : "")} data-grupo={g} aria-pressed={g === gEf} disabled={!n} onClick={() => setGrupo(g)}>
                      <b>{n}</b>
                      <span>{l}</span>
                    </button>
                  ))}
                </div>
                <div className="pjbar" role="img" aria-label={nums.map(([l, n]) => l + ": " + n).join(", ")}>
                  {nums.map(([l, n, k]) => (n ? <i key={l} className={"k-" + k} style={{ flexGrow: n }} /> : null))}
                </div>
                <table className="pjtab" aria-label={"Equipe do projeto: " + rotuloG.toLowerCase()}>
                  <thead>
                    <tr>
                      <th>Colaborador</th>
                      <th>Barco</th>
                      <th>Situação</th>
                      <th>Detalhe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doGrupo.map((x) => (
                      <tr key={x.p.id}>
                        <td>
                          <div className="pjp">
                            <i aria-hidden="true">{iniciais(unesc(x.p.name))}</i>
                            <div>
                              <b>{unesc(x.p.name)}</b>
                              {x.p.role ? <div className="mute">{unesc(x.p.role)}</div> : null}
                            </div>
                          </div>
                        </td>
                        <td>{unesc(nomeBarco(S, x.p.boat)) || <span className="mute">—</span>}</td>
                        <td>
                          <ChipSituacao z={x.z} semBarco />
                        </td>
                        <td className="mute">{subSituacao(x.z) || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        ) : null}
      </div>
    );
  } else if (sel) {
    if (sel === "emb" || sel === "tr" || sel === "folga" || sel === "ag") {
      const [nome, itens] = pessoas[sel];
      titulo = nome + " (" + itens.length + ")";
      corpo = !itens.length ? (
        <p className="empty">Nada a mostrar nesta situação.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Barco</th>
              <th>Situação</th>
              <th>Próximo embarque</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((x) => (
              <tr key={x.p.id}>
                <td>
                  <b>{unesc(x.p.name)}</b>
                  <div className="mute">{unesc(x.p.role)}</div>
                </td>
                <td>{unesc(nomeBarco(S, x.p.boat)) || <span className="mute">—</span>}</td>
                <td>
                  {x.c.st === "aboard" ? (
                    <Chip k="sea">Embarcado</Chip>
                  ) : x.c.st === "transit" ? (
                    <Chip k="warn">{x.c.sentido === "ida" ? "Translado de ida" : "Translado de volta"}</Chip>
                  ) : x.c.st === "standby" ? (
                    <Chip k="warn">Stand-by</Chip>
                  ) : x.c.st === "comp" ? (
                    <Chip k="ok">Folga compensatória</Chip>
                  ) : x.c.st === "wait" || x.c.st === "future" ? (
                    <Chip k="warn">Aguardando embarque</Chip>
                  ) : (
                    <Chip k="ok">Folga</Chip>
                  )}
                </td>
                <td>{fmtProximo(x.c.next)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    } else {
      const [nome, itens] = cursos[sel];
      titulo = nome + " (" + itens.length + ")";
      corpo = !itens.length ? (
        <p className="empty">Nada a mostrar nesta situação.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Curso</th>
              <th>Colaborador</th>
              <th>Validade</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {[...itens]
              .sort((a, b) => a.valid - b.valid)
              .map((c) => {
                const s = estadoQualquer(c, T);
                return (
                  <tr key={c.pid + "|" + c.name}>
                    <td>{c.name}</td>
                    <td>{unesc(pessoa(S, c.pid)?.name ?? "—")}</td>
                    <td>{fmt(c.valid)}</td>
                    <td>
                      <Chip k={s.k}>{s.t}</Chip>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      );
    }
  }

  return (
    <>
      <div className={"cards " + ["r3", "r4", "r5"][+comTranslado + +comAguardando]} id="c1" hidden={oculto}>
        {card("emb", "Embarcados hoje", "")}
        {comTranslado ? card("tr", "Em translado ou stand-by hoje", "") : null}
        {card("folga", "De folga hoje", "")}
        {comAguardando ? card("ag", "Aguardando embarque", "") : null}
        {card("proj", "Projetos ativos", "")}
      </div>
      {pendentes.length ? (
        <div className="cards" id="c2" hidden={oculto}>
          {/* alinhados à direita, como a fileira de cima (grade de 5 colunas) */}
          {pendentes.map(([k, l, cls], i) =>
            i === 0 && pendentes.length < 5 ? card(k, l, cls + " ini", { "--ini": 6 - pendentes.length } as CSSProperties) : card(k, l, cls),
          )}
        </div>
      ) : (
        <p className="mute tudoemdia" id="c2" hidden={oculto}>
          Nenhum curso, ASO ou Norueguês vencido ou vencendo nos próximos 90 dias.
        </p>
      )}
      <section ref={lista} className={"panel" + (sel ? "" : " off")} id="plst" aria-labelledby="lt" hidden={oculto}>
        <div className="lhead">
          <h2 id="lt">{titulo}</h2>
          <button
            className="ghost"
            id="lfechar"
            type="button"
            onClick={() => {
              const k = sel;
              setSel(null);
              if (k) document.querySelector<HTMLElement>('[data-sel="' + k + '"]')?.focus();
            }}
          >
            Fechar
          </button>
        </div>
        <div className="scroll" id="lst" aria-live="polite">
          {corpo}
        </div>
      </section>
    </>
  );
}
