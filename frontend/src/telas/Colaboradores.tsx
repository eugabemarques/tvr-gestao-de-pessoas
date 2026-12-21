/** Colaboradores: busca e lista com situação, documentos pendentes e cursos. */
import { useState } from "react";
import { useAcoes } from "../acoes";
import { alternarInativo } from "../dominio/cadastros";
import { Chip, ChipPendencias, ChipSituacao, subSituacao } from "../componentes/Comuns";
import { nomeSetor, setor, SETORES } from "../dominio/documentos";
import { nomeBarco, situacao } from "../dominio/escala";
import { botoesPagina, paginar } from "../dominio/paginacao";
import { projeto } from "../dominio/projetos";
import { porNome, unesc } from "../dominio/texto";
import { courseState } from "../dominio/validade";
import { loja, T, toast, useEstado } from "../loja";

const POR_PAGINA = 10;

export function Colaboradores({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const { abrirColab, abrirPasta } = useAcoes();
  const [busca, setBusca] = useState("");
  // filtro por setor: "" = todos, "-" = sem setor
  const [fSetor, setFSetor] = useState("");
  const q = busca.toLowerCase().trim();
  const doSetor = (p: { setor?: string }) => (fSetor === "" ? true : fSetor === "-" ? !setor(p.setor) : p.setor === fSetor);
  // em ordem alfabética (sem diferenciar acentos e maiúsculas: "Álvaro" vem junto de "Alvaro")
  const todos = porNome(S.people).filter(
    (p) => doSetor(p) && unesc(p.name + " " + p.role + " " + nomeBarco(S, p.boat) + " " + nomeSetor(p.setor) + " " + (projeto(S, p.proj)?.name || "")).toLowerCase().includes(q),
  );
  const qtdSetor = (k: string) => S.people.filter((p) => (k === "-" ? !setor(p.setor) : p.setor === k)).length;
  const semSetor = qtdSetor("-");
  // 10 por página; a busca procura em todos e volta para a 1ª página
  const [pag, setPag] = useState(1);
  const pg = paginar(todos, pag, POR_PAGINA),
    rows = pg.itens;
  const irPara = (n: number) => {
    setPag(n);
    document.getElementById("t-co")?.scrollIntoView({ block: "nearest" });
  };

  return (
    <section className="panel" aria-labelledby="t-co" hidden={oculto}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 14 }}>
        <h2 id="t-co" style={{ margin: 0 }}>
          Colaboradores
        </h2>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button id="novoc" type="button" onClick={() => abrirColab(null)}>
            Novo colaborador
          </button>
        </div>
      </div>
      <div className="filtros">
        <label>
          Buscar
          <input type="search" id="busca" placeholder="Nome, cargo, setor, projeto ou barco" autoComplete="off" value={busca} onChange={(e) => { setBusca(e.target.value); setPag(1); }} />
        </label>
        <label>
          Setor
          <select
            id="fsetor"
            value={fSetor}
            onChange={(e) => {
              setFSetor(e.target.value);
              setPag(1);
            }}
          >
            <option value="">Todos os setores ({S.people.length})</option>
            {Object.entries(SETORES).map(([k, s]) => (
              <option key={k} value={k}>
                {s.nome + " (" + qtdSetor(k) + ")"}
              </option>
            ))}
            {semSetor ? <option value="-">{"Sem setor (" + semSetor + ")"}</option> : null}
          </select>
        </label>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Situação</th>
              <th>Cursos</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="colabs">
            {rows.length ? (
              rows.map((p) => {
                const cs = S.courses.filter((k) => k.pid == p.id).map((c) => courseState(c, T));
                const nb = cs.filter((s) => s.k === "bad").length,
                  nw = cs.filter((s) => s.k === "warn").length;
                const z = situacao(S, p, T),
                  sub = subSituacao(z);
                return (
                  <tr key={p.id}>
                    <td>
                      <b>{unesc(p.name)}</b>
                      <div className="mute">{[nomeSetor(p.setor), unesc(projeto(S, p.proj)?.name || ""), unesc(p.role)].filter(Boolean).join(" · ")}</div>
                      {p.inativo ? <Chip k="off">Inativo</Chip> : <ChipPendencias p={p} />}
                    </td>
                    <td>
                      <ChipSituacao z={z} />
                      {sub ? <div className="mute">{sub}</div> : null}
                    </td>
                    <td>
                      {nb ? (
                        <Chip k="bad">{nb + (nb > 1 ? " vencidos" : " vencido")}</Chip>
                      ) : nw ? (
                        <Chip k="warn">{nw + " vencendo"}</Chip>
                      ) : cs.length ? (
                        <Chip k="ok">Em dia</Chip>
                      ) : (
                        <span className="mute">Sem cursos</span>
                      )}
                    </td>
                    <td>
                      <button className="ghost" onClick={() => abrirPasta(p.id)}>
                        Pasta
                      </button>{" "}
                      <button className="ghost" onClick={() => abrirColab(p.id)}>
                        Editar
                      </button>{" "}
                      <button
                        className="ghost"
                        title={p.inativo ? "Reativar: os cursos voltam a ser cobrados no Painel" : "Inativar: fora dos projetos embarcados; os cursos deixam de ser cobrados no Painel"}
                        onClick={() => {
                          const r = loja.mutar((E) => alternarInativo(E, p.id));
                          if (r) toast(unesc(p.name) + (r.inativo ? " inativado. Os cursos continuam em Cursos, sem cobrança no Painel." : " reativado."));
                        }}
                      >
                        {p.inativo ? "Reativar" : "Inativar"}
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={4} className="empty">
                  Nenhum colaborador encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pg.total ? (
        <nav className="paginacao" aria-label="Páginas da lista de colaboradores">
          <span className="mute" id="pg-info">
            {pg.paginas > 1 ? `Mostrando ${pg.de}–${pg.ate} de ${pg.total} colaboradores` : `${pg.total} ${pg.total === 1 ? "colaborador" : "colaboradores"}`}
          </span>
          {pg.paginas > 1 ? (
            <div className="row pg-botoes">
              <button type="button" className="ghost" id="pg-ant" disabled={pg.pagina === 1} onClick={() => irPara(pg.pagina - 1)}>
                ‹ Anterior
              </button>
              {botoesPagina(pg.pagina, pg.paginas).map((n, i) =>
                n == null ? (
                  <span key={"r" + i} className="mute" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={n}
                    type="button"
                    className={n === pg.pagina ? "pg-num atual" : "ghost pg-num"}
                    aria-current={n === pg.pagina ? "page" : undefined}
                    aria-label={"Página " + n}
                    onClick={() => irPara(n)}
                  >
                    {n}
                  </button>
                ),
              )}
              <button type="button" className="ghost" id="pg-prox" disabled={pg.pagina === pg.paginas} onClick={() => irPara(pg.pagina + 1)}>
                Próxima ›
              </button>
            </div>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
