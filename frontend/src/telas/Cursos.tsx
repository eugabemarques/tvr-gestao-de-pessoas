/** Cursos, ASO e Norueguês por validade: um bloco por curso, com legenda, gráfico circular e a lista da faixa escolhida. */
import { useState } from "react";
import { useAcoes } from "../acoes";
import { Chip } from "../componentes/Comuns";
import { fmt } from "../dominio/datas";
import { pessoa } from "../dominio/escala";
import { unesc } from "../dominio/texto";
import { ANOS_NORUEGUES, blocosCursos, estadoQualquer, isAso, isNoruegues, NORUEGUES, type BlocoCurso, type ChaveFaixaBloco } from "../dominio/validade";
import type { Curso } from "../dominio/tipos";
import { T, useEstado } from "../loja";

/** Cores de situação do sistema; "61 a 90 dias" é o amarelo mais claro, para separar de "até 60 dias". */
const COR: Record<ChaveFaixaBloco, string> = {
  bad: "var(--bad)",
  w60: "var(--warn)",
  warn: "var(--warn)",
  w90: "color-mix(in srgb, var(--warn) 50%, var(--panel))",
  ok: "var(--ok)",
};

function LinhaCurso({ c }: { c: Curso }) {
  const S = useEstado();
  const { abrirPasta, abrirCurso } = useAcoes();
  const s = estadoQualquer(c, T),
    p = pessoa(S, c.pid);
  return (
    <tr>
      <td>
        {p ? (
          <>
            <button type="button" className="linkb" onClick={() => abrirPasta(p.id)}>
              {unesc(p.name)}
            </button>
            {p.inativo ? (
              <>
                {" "}
                <Chip k="off">Inativo</Chip>
              </>
            ) : null}
          </>
        ) : (
          <span className="mute">—</span>
        )}
        {isAso(c) && c.name !== "ASO" ? <div className="mute">{c.name}</div> : null}
      </td>
      <td>{fmt(c.valid)}</td>
      <td>
        <Chip k={s.k}>{s.t}</Chip>
      </td>
      <td>
        <button className="ghost" type="button" onClick={() => abrirCurso(c.pid + "|" + c.name, isAso(c) ? "a" : isNoruegues(c) ? "n" : "c")}>
          Editar
        </button>
      </td>
    </tr>
  );
}

/** Gráfico circular das faixas; o centro mostra a faixa em foco (passando o mouse ou escolhida) ou o total. */
function Rosca({ b, foco, setFoco, sel, setSel }: { b: BlocoCurso; foco: ChaveFaixaBloco | null; setFoco: (k: ChaveFaixaBloco | null) => void; sel: ChaveFaixaBloco | null; setSel: (k: ChaveFaixaBloco | null) => void }) {
  // Pontas arredondadas: cada fatia encolhe a espessura do traço (as pontas redondas avançam meia espessura de cada lado) mais o vão entre fatias.
  const R = 62,
    C = 2 * Math.PI * R,
    ESP = 16,
    partes = b.faixas.filter((f) => f.itens.length),
    varias = partes.length > 1,
    vao = varias ? 5 : 0;
  let acc = 0;
  const destaque = foco ?? sel;
  const f = destaque ? b.faixas.find((x) => x.k === destaque) : undefined;
  return (
    <div className="rosca">
      <svg viewBox="0 0 160 160" aria-hidden="true">
        {partes.map((p) => {
          const len = (p.itens.length / b.total) * C;
          const ini = acc;
          acc += len;
          const ativo = !destaque || destaque === p.k;
          return (
            <g key={p.k} onMouseEnter={() => setFoco(p.k)} onMouseLeave={() => setFoco(null)} onClick={() => setSel(sel === p.k ? null : p.k)}>
              <circle cx="80" cy="80" r={R} className="rosca-alvo" strokeDasharray={len + " " + C} strokeDashoffset={-ini} />
              <circle
                cx="80"
                cy="80"
                r={R}
                className="rosca-seg"
                style={{ stroke: COR[p.k], opacity: ativo ? 1 : 0.35 }}
                strokeLinecap={varias ? "round" : "butt"}
                strokeDasharray={(varias ? Math.max(len - ESP - vao, 0.01) : len) + " " + C}
                strokeDashoffset={varias ? -ini - (ESP + vao) / 2 : 0}
              />
            </g>
          );
        })}
      </svg>
      <div className="rosca-centro">
        {f ? (
          <>
            <b>{f.itens.length}</b>
            <span>{f.rotulo}</span>
          </>
        ) : (
          <>
            <b>{b.total}</b>
            <span>{b.total === 1 ? "colaborador" : "colaboradores"}</span>
          </>
        )}
      </div>
    </div>
  );
}

function Bloco({ b }: { b: BlocoCurso }) {
  const [sel, setSel] = useState<ChaveFaixaBloco | null>(null);
  const [foco, setFoco] = useState<ChaveFaixaBloco | null>(null);
  const fsel = sel ? b.faixas.find((f) => f.k === sel) : undefined;
  const id = "cb-" + b.nome.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return (
    <section className={"cbloco" + (fsel ? " aberto" : "")} aria-labelledby={id}>
      <div className="cbtopo">
        <h3 id={id}>{b.nome}</h3>
        {b.tipo === "n" ? <span className="mute">{"Exame médico offshore, válido por " + ANOS_NORUEGUES + " anos"}</span> : null}
      </div>
      <div className="cbcorpo">
        <div className="cbleg" role="group" aria-label={"Situação de " + b.nome}>
          <div className="cbcab" aria-hidden="true">
            <span />
            <span>Situação</span>
            <span>Colab.</span>
          </div>
          {b.faixas.map((f, i) => (
            <button
              key={f.k}
              type="button"
              className={"cbitem" + (sel === f.k ? " on" : "") + (foco === f.k ? " foco" : "")}
              disabled={!f.itens.length}
              aria-expanded={sel === f.k}
              onMouseEnter={() => setFoco(f.k)}
              onMouseLeave={() => setFoco(null)}
              onClick={() => setSel(sel === f.k ? null : f.k)}
            >
              <span className="cbmarca" style={{ background: COR[f.k] }} aria-hidden="true" />
              <span className="cbnum">{i + 1}</span>
              <span className="cbrot">{f.rotulo}</span>
              <b>{f.itens.length}</b>
            </button>
          ))}
        </div>
        <Rosca b={b} foco={foco} setFoco={setFoco} sel={sel} setSel={setSel} />
      </div>
      {fsel ? (
        <div className="scroll cblista">
          <table>
            <thead>
              <tr>
                <th>{fsel.rotulo}</th>
                <th>Validade</th>
                <th>Situação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {fsel.itens.map((c) => (
                <LinhaCurso key={c.pid + "|" + c.name} c={c} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

export function Cursos({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const { abrirCurso } = useAcoes();
  const [busca, setBusca] = useState("");
  const todos = blocosCursos(S.courses, T);
  const q = busca.trim().toLowerCase();
  const blocos = q ? todos.filter((b) => b.nome.toLowerCase().includes(q) || (b.tipo === "n" && "noruegues norueguês".includes(q))) : todos;

  return (
    <>
      <section className="panel" aria-labelledby="t-cu" hidden={oculto}>
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <h2 id="t-cu" style={{ margin: 0 }}>
            Cursos por validade
          </h2>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button type="button" id="novocur" onClick={() => abrirCurso(null, "c")}>
              Novo curso
            </button>
            <button type="button" className="ghost" id="novoas" onClick={() => abrirCurso(null, "a")}>
              Novo ASO
            </button>
            <button type="button" className="ghost" id="novono" title={NORUEGUES} onClick={() => abrirCurso(null, "n")}>
              Novo Norueguês
            </button>
          </div>
        </div>
        <input className="cbbusca" id="cbusca" type="search" aria-label="Buscar curso" placeholder="Buscar curso" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <p className="mute" style={{ margin: 0 }}>
          Clique numa situação (ou no gráfico) para ver os colaboradores.
        </p>
      </section>
      <div className="cblocos" id="cblocos" hidden={oculto}>
        {blocos.length ? (
          blocos.map((b) => <Bloco key={b.nome} b={b} />)
        ) : (
          <p className="panel empty">{todos.length ? "Nenhum curso encontrado." : "Nenhum curso cadastrado."}</p>
        )}
      </div>
    </>
  );
}
