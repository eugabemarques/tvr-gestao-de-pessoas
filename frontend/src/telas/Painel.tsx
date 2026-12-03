/** Painel: cartões de resumo e listagem do cartão escolhido. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Chip, ChipSituacao, subSituacao } from "../componentes/Comuns";
import { nomeSetor } from "../dominio/documentos";
import { fmt } from "../dominio/datas";
import { nomeBarco, pessoa } from "../dominio/escala";
import { equipeDoProjeto, projetosAtivos, resumoEquipe } from "../dominio/projetos";
import { unesc } from "../dominio/texto";
import { estadoQualquer, gruposPainel, type ChavePainel } from "../dominio/validade";
import { T, useEstado } from "../loja";

export function Painel({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const [sel, setSel] = useState<ChavePainel | null>(null);
  // projeto escolhido no cartão "Projetos ativos"
  const [proj, setProj] = useState<number | null>(null);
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
  // o cartão aberto zerou (ex.: curso renovado, translado terminou): fecha a lista
  if (sel && (sel === "tr" || PENDENCIAS.some(([k]) => k === sel)) && qtd(sel) === 0) setSel(null);

  let titulo = "Listagem",
    corpo: ReactNode = null;
  if (sel === "proj") {
    // com um só projeto ativo, ele já vem escolhido
    const pr = ativos.find((p) => p.id === proj) || (ativos.length === 1 ? ativos[0] : null);
    const eq = pr ? equipeDoProjeto(S, pr, T) : [];
    const rs = resumoEquipe(eq);
    titulo = "Projetos ativos (" + ativos.length + ")";
    corpo = !ativos.length ? (
      <p className="empty">Nenhum projeto ativo. Cadastre os projetos na tela Projetos.</p>
    ) : (
      <>
        <div className="pjmenu" role="group" aria-label="Projetos ativos">
          {ativos.map((p) => (
            <button key={p.id} type="button" className={"pjb" + (pr?.id === p.id ? " on" : "")} data-pj={p.id} aria-pressed={pr?.id === p.id} onClick={() => setProj(p.id)}>
              <b>{unesc(p.name)}</b>
              <span>{nomeSetor(p.setor) + " · " + equipeDoProjeto(S, p, T).length + " colaborador" + (equipeDoProjeto(S, p, T).length === 1 ? "" : "es")}</span>
            </button>
          ))}
        </div>
        {!pr ? (
          <p className="mute">Escolha um projeto para ver a equipe.</p>
        ) : !eq.length ? (
          <p className="empty">Ninguém neste projeto ainda. Escolha o projeto na ficha do colaborador (Dados pessoais).</p>
        ) : (
          <>
            <p className="mute pjres">
              {[
                nomeSetor(pr.setor),
                rs.bordo + " a bordo",
                rs.translado ? rs.translado + " em translado ou stand-by" : "",
                rs.folga + " de folga",
                rs.ferias ? rs.ferias + " de férias" : "",
                rs.semEscala ? rs.semEscala + " sem escala" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <table>
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th>Barco</th>
                  <th>Situação</th>
                  <th>Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {eq.map((x) => (
                  <tr key={x.p.id}>
                    <td>
                      <b>{unesc(x.p.name)}</b>
                      <div className="mute">{unesc(x.p.role)}</div>
                    </td>
                    <td>{unesc(nomeBarco(S, x.p.boat)) || <span className="mute">—</span>}</td>
                    <td>
                      <ChipSituacao z={x.z} semBarco />
                    </td>
                    <td>{subSituacao(x.z)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </>
    );
  } else if (sel) {
    if (sel === "emb" || sel === "tr" || sel === "folga") {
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
                  ) : (
                    <Chip k="ok">Folga</Chip>
                  )}
                </td>
                <td>{fmt(x.c.next)}</td>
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
      <div className={"cards " + (comTranslado ? "r4" : "r3")} id="c1" hidden={oculto}>
        {card("emb", "Embarcados hoje", "")}
        {comTranslado ? card("tr", "Em translado ou stand-by hoje", "") : null}
        {card("folga", "De folga hoje", "")}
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
