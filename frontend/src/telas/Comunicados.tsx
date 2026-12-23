/**
 * Comunicados (só Acesso total): avisos e aniversários que aparecem no Portal TOVERI e quem já deu ciência.
 * Os dados e as regras (quando um aviso está no ar, ciência uma vez por pessoa) ficam no servidor
 * (Comunicados.cs); o portal lê pela rota /api/portal/comunicados com o login Microsoft de cada pessoa.
 */
import { useCallback, useEffect, useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { SETORES } from "../dominio/documentos";
import { toast } from "../loja";
import {
  cienciasComunicado,
  criarComunicado,
  editarComunicado,
  excluirComunicado,
  listarComunicados,
  type CienciaComunicado,
  type Comunicado,
  type ComunicadoAdmin,
  type EntradaComunicado,
} from "../servidor/api";

const CATEGORIAS = ["Geral", "RH", "Segurança", "Operação", "TI", "Eventos"];

const CHIP: Record<string, string> = { "no ar": "c-ok", hoje: "c-ok", agendado: "c-warn", expirado: "c-off", passou: "c-off" };
const ROTULO: Record<string, string> = { "no ar": "No ar", hoje: "Hoje", agendado: "Agendado", expirado: "Expirado", passou: "Já passou" };

const dois = (n: number) => String(n).padStart(2, "0");
/** ISO (UTC) → valor de <input type="datetime-local"> no horário de quem está usando. */
const paraLocal = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(+d)) return "";
  return d.getFullYear() + "-" + dois(d.getMonth() + 1) + "-" + dois(d.getDate()) + "T" + dois(d.getHours()) + ":" + dois(d.getMinutes());
};
const dataBr = (s: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "");
const dataHoraBr = (iso: string) => {
  const d = new Date(iso);
  return isNaN(+d) ? "" : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

/** Quando o comunicado aparece no portal, em texto curto para a lista. */
function quando(c: Comunicado): string {
  if (c.tipo === "aniversario") return (c.anual ? "Todo ano em " + dataBr(c.publicar).slice(0, 5) : "Em " + dataBr(c.publicar)) + (c.setor ? " · " + c.setor : "");
  const ini = dataHoraBr(c.publicar);
  return "Desde " + ini + (c.expira ? " até " + dataBr(c.expira) : " · sem data para sair");
}

interface Form {
  tipo: "aviso" | "aniversario";
  titulo: string;
  texto: string;
  categoria: string;
  fixado: boolean;
  /** Aviso: datetime-local (vazio = agora). Aniversário: data. */
  publicar: string;
  expira: string;
  nome: string;
  setor: string;
  anual: boolean;
}
const VAZIO: Form = { tipo: "aviso", titulo: "", texto: "", categoria: "Geral", fixado: false, publicar: "", expira: "", nome: "", setor: "", anual: true };

const doComunicado = (c: Comunicado): Form => ({
  tipo: c.tipo,
  titulo: c.titulo,
  texto: c.texto,
  categoria: c.categoria,
  fixado: c.fixado,
  publicar: c.tipo === "aviso" ? paraLocal(c.publicar) : c.publicar,
  expira: c.expira,
  nome: c.nome,
  setor: c.setor,
  anual: c.anual,
});

function paraEntrada(f: Form): EntradaComunicado {
  const aviso = f.tipo === "aviso";
  return {
    tipo: f.tipo,
    titulo: f.titulo.trim(),
    texto: f.texto.trim(),
    categoria: aviso ? f.categoria : "",
    fixado: aviso && f.fixado,
    publicar: aviso ? (f.publicar ? new Date(f.publicar).toISOString() : "") : f.publicar,
    expira: aviso ? f.expira : "",
    nome: aviso ? "" : f.nome.trim(),
    setor: aviso ? "" : f.setor,
    anual: !aviso && f.anual,
  };
}

/** Cadastro e edição de um comunicado. */
function EditarComunicado({ alvo, aoFechar, aoSalvar }: { alvo: { c: Comunicado | null } | null; aoFechar: () => void; aoSalvar: () => void }) {
  const [f, setF] = useState<Form>(VAZIO);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!alvo) return;
    setF(alvo.c ? doComunicado(alvo.c) : VAZIO);
    setErro("");
  }, [alvo]);
  const m = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const aviso = f.tipo === "aviso";

  const salvar = async () => {
    setErro("");
    if (aviso && (!f.titulo.trim() || !f.texto.trim())) return setErro("Preencha o título e o texto do aviso.");
    if (!aviso && (!f.nome.trim() || !f.publicar)) return setErro("Preencha o nome e a data do aniversário.");
    setOcupado(true);
    try {
      const e = paraEntrada(f);
      if (alvo?.c) await editarComunicado(alvo.c.id, e);
      else await criarComunicado(e);
      toast(alvo?.c ? "Comunicado atualizado." : aviso ? "Aviso cadastrado." : "Aniversário cadastrado.");
      aoSalvar();
      aoFechar();
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialogo aberto={!!alvo} aoFechar={aoFechar} rotulo="t-com" foco={alvo?.c ? "#com-titulo" : "#com-tipo"}>
      <h2 id="t-com">{alvo?.c ? "Editar comunicado" : "Novo comunicado"}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
      >
        <label>
          Tipo
          <select id="com-tipo" value={f.tipo} disabled={!!alvo?.c} onChange={(e) => m("tipo", e.target.value as Form["tipo"])}>
            <option value="aviso">Aviso</option>
            <option value="aniversario">Aniversário</option>
          </select>
        </label>
        {aviso ? (
          <>
            <label>
              Título
              <input id="com-titulo" maxLength={120} value={f.titulo} onChange={(e) => m("titulo", e.target.value)} />
            </label>
            <label>
              Texto
              <textarea id="com-texto" rows={5} maxLength={4000} value={f.texto} onChange={(e) => m("texto", e.target.value)} />
            </label>
            <div className="g2">
              <label>
                Categoria
                <select id="com-cat" value={f.categoria} onChange={(e) => m("categoria", e.target.value)}>
                  {(CATEGORIAS.includes(f.categoria) ? CATEGORIAS : [...CATEGORIAS, f.categoria]).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="com-fix">
                <input type="checkbox" id="com-fixado" checked={f.fixado} onChange={(e) => m("fixado", e.target.checked)} />
                <span>Fixar no topo do portal</span>
              </label>
              <label>
                Publicar em
                <input type="datetime-local" id="com-publicar" value={f.publicar} onChange={(e) => m("publicar", e.target.value)} />
                <span className="mute com-dica">Em branco: publica agora.</span>
              </label>
              <label>
                Sai do ar depois de
                <input type="date" id="com-expira" value={f.expira} onChange={(e) => m("expira", e.target.value)} />
                <span className="mute com-dica">Em branco: fica até ser excluído.</span>
              </label>
            </div>
          </>
        ) : (
          <>
            <div className="g2">
              <label>
                Nome
                <input id="com-nome" maxLength={120} value={f.nome} onChange={(e) => m("nome", e.target.value)} />
              </label>
              <label>
                Setor
                <select id="com-setor" value={f.setor} onChange={(e) => m("setor", e.target.value)}>
                  <option value="">—</option>
                  {Object.values(SETORES).map((s) => (
                    <option key={s.nome}>{s.nome}</option>
                  ))}
                  {f.setor && !Object.values(SETORES).some((s) => s.nome === f.setor) ? <option>{f.setor}</option> : null}
                </select>
              </label>
              <label>
                Data do aniversário
                <input type="date" id="com-data" value={f.publicar} onChange={(e) => m("publicar", e.target.value)} />
              </label>
              <label className="com-fix">
                <input type="checkbox" id="com-anual" checked={f.anual} onChange={(e) => m("anual", e.target.checked)} />
                <span>Repetir todo ano</span>
              </label>
            </div>
            <label>
              Título <span className="mute com-op">(opcional)</span>
              <input id="com-titulo" maxLength={120} placeholder={"Feliz aniversário, " + (f.nome.trim().split(/\s+/)[0] || "…") + "!"} value={f.titulo} onChange={(e) => m("titulo", e.target.value)} />
            </label>
            <label>
              Mensagem <span className="mute com-op">(opcional)</span>
              <textarea id="com-texto" rows={3} maxLength={4000} placeholder="Em branco: mensagem padrão de parabéns." value={f.texto} onChange={(e) => m("texto", e.target.value)} />
            </label>
          </>
        )}
        <div className="row">
          {erro ? (
            <p className="ferr" role="alert">
              {erro}
            </p>
          ) : null}
          <button type="button" className="ghost" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" id="com-salvar" disabled={ocupado}>
            {alvo?.c ? "Salvar" : "Cadastrar"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] as string);

/** Quem deu ciência num aviso, com opção de imprimir ou salvar em PDF. */
function Ciencias({ id, aoFechar }: { id: string | null; aoFechar: () => void }) {
  const [dados, setDados] = useState<{ comunicado: Comunicado; ciencias: CienciaComunicado[] } | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setDados(null);
    setErro("");
    if (!id) return;
    cienciasComunicado(id)
      .then(setDados)
      .catch((x: unknown) => setErro(x instanceof Error ? x.message : "Não foi possível carregar."));
  }, [id]);

  const imprimir = () => {
    if (!dados) return;
    const w = window.open("", "_blank");
    if (!w) return toast("O navegador bloqueou a janela de impressão.");
    const linhas = dados.ciencias.map((c) => "<tr><td>" + esc(c.nome) + "</td><td>" + esc(c.email) + "</td><td>" + esc(dataHoraBr(c.quando)) + "</td></tr>").join("");
    w.document.write(
      '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ciências: ' +
        esc(dados.comunicado.titulo) +
        "</title><style>body{font:14px system-ui,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:#555}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #ddd}th{font-size:12px;text-transform:uppercase;color:#555}</style></head><body><h1>" +
        esc(dados.comunicado.titulo) +
        "</h1><p>" +
        dados.ciencias.length +
        (dados.ciencias.length === 1 ? " pessoa deu ciência" : " pessoas deram ciência") +
        " · emitido em " +
        esc(new Date().toLocaleString("pt-BR")) +
        "</p><table><thead><tr><th>Nome</th><th>E-mail</th><th>Ciência em</th></tr></thead><tbody>" +
        linhas +
        "</tbody></table></body></html>",
    );
    w.document.close();
    w.focus();
    w.print();
  };

  const n = dados?.ciencias.length ?? 0;
  return (
    <Dialogo aberto={!!id} aoFechar={aoFechar} rotulo="t-cie" fecharFora>
      <h2 id="t-cie">Quem deu ciência</h2>
      {erro ? (
        <p className="ferr" role="alert">
          {erro}
        </p>
      ) : null}
      {dados ? (
        <>
          <p className="mute" style={{ marginTop: 0 }} id="cie-resumo">
            <b>{dados.comunicado.titulo}</b> · {n === 0 ? "ninguém confirmou ainda" : n + (n === 1 ? " pessoa confirmou" : " pessoas confirmaram")}
          </p>
          {n ? (
            <div className="scroll">
              <table id="cie-lista">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>E-mail</th>
                    <th>Ciência em</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.ciencias.map((c) => (
                    <tr key={c.email}>
                      <td>{c.nome}</td>
                      <td>{c.email}</td>
                      <td>{dataHoraBr(c.quando)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : !erro ? (
        <p className="mute">Carregando…</p>
      ) : null}
      <div className="row">
        <button type="button" className="ghost" id="cie-imprimir" disabled={!n} onClick={imprimir}>
          Imprimir / PDF
        </button>
        <button type="button" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Dialogo>
  );
}

export function Comunicados({ oculto }: { oculto: boolean }) {
  const [lista, setLista] = useState<ComunicadoAdmin[] | null>(null);
  const [erro, setErro] = useState("");
  const [editar, setEditar] = useState<{ c: Comunicado | null } | null>(null);
  const [ciencias, setCiencias] = useState<string | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"atuais" | "todos">("atuais");

  const carregar = useCallback(() => {
    listarComunicados()
      .then((r) => {
        setLista(r.comunicados);
        setErro("");
      })
      .catch((x: unknown) => setErro(x instanceof Error ? x.message : "Não foi possível carregar os comunicados."));
  }, []);
  useEffect(() => {
    if (!oculto) carregar();
  }, [oculto, carregar]);

  const excluir = async (id: string) => {
    try {
      await excluirComunicado(id);
      toast("Comunicado excluído do portal.");
      setApagando(null);
      carregar();
    } catch (x) {
      toast(x instanceof Error ? x.message : "Não foi possível excluir.");
    }
  };

  const atual = (a: ComunicadoAdmin) => a.situacao !== "expirado" && a.situacao !== "passou";
  const visiveis = (lista || []).filter((a) => filtro === "todos" || atual(a));
  const antigos = (lista || []).filter((a) => !atual(a)).length;

  const cartao = (a: ComunicadoAdmin) => {
    const c = a.comunicado;
    const niver = c.tipo === "aniversario";
    return (
      <article className={"panel com-item" + (atual(a) ? "" : " enc")} key={c.id} data-id={c.id}>
        <div className="bh">
          <div>
            <div className="com-tags">
              <span className={"chip " + (CHIP[a.situacao] || "c-off")}>{ROTULO[a.situacao] || a.situacao}</span>
              <span className="chip c-sea">{niver ? "Aniversário" : c.categoria}</span>
              {c.fixado ? <span className="chip c-warn">Fixado</span> : null}
            </div>
            <h3>{niver ? c.nome : c.titulo}</h3>
            <div className="mute">{quando(c)}</div>
          </div>
          <div className="row com-acoes">
            <button type="button" className="ghost" onClick={() => setEditar({ c })}>
              Editar
            </button>
            {apagando === c.id ? (
              <>
                <button type="button" className="com-confirma" onClick={() => void excluir(c.id)}>
                  Confirmar exclusão
                </button>
                <button type="button" className="ghost" onClick={() => setApagando(null)}>
                  Manter
                </button>
              </>
            ) : (
              <button type="button" className="ghost" onClick={() => setApagando(c.id)}>
                Excluir
              </button>
            )}
          </div>
        </div>
        <p className="com-texto">{niver ? c.titulo + " " + c.texto : c.texto}</p>
        <div className="com-pe">
          {niver ? (
            <span className="mute">Aniversários não pedem ciência.</span>
          ) : (
            <button type="button" className="linkb com-cie" onClick={() => setCiencias(c.id)}>
              {a.ciencias === 0 ? "Ninguém deu ciência ainda" : a.ciencias + (a.ciencias === 1 ? " pessoa deu ciência" : " pessoas deram ciência")} →
            </button>
          )}
          <span className="mute">
            Por {c.autor || a.criadoPor}
            {a.atualizadoPor && a.atualizadoEm ? " · editado por " + a.atualizadoPor + " em " + dataHoraBr(a.atualizadoEm) : ""}
          </span>
        </div>
      </article>
    );
  };

  return (
    <section id="comunicados" hidden={oculto}>
      <div className="row bbar">
        <p className="mute">
          O que for cadastrado aqui aparece em <b>Avisos</b> no Portal TOVERI. Cada pessoa confirma a leitura no portal e você acompanha quem já deu ciência.
        </p>
        <button type="button" id="novocom" onClick={() => setEditar({ c: null })}>
          Novo comunicado
        </button>
      </div>
      {erro ? (
        <p className="ferr" role="alert">
          {erro}
        </p>
      ) : null}
      {antigos ? (
        <div className="row com-filtro">
          <label className="com-fix">
            <input type="checkbox" id="com-todos" checked={filtro === "todos"} onChange={(e) => setFiltro(e.target.checked ? "todos" : "atuais")} />
            <span>Mostrar também os que já saíram do ar ({antigos})</span>
          </label>
        </div>
      ) : null}
      {lista === null && !erro ? <p className="mute">Carregando…</p> : null}
      {lista && !visiveis.length ? <p className="empty">Nenhum comunicado {filtro === "atuais" && antigos ? "no ar ou agendado" : "cadastrado"}. Use “Novo comunicado” para começar.</p> : null}
      <div className="com-lista">{visiveis.map(cartao)}</div>

      <EditarComunicado alvo={editar} aoFechar={() => setEditar(null)} aoSalvar={carregar} />
      <Ciencias id={ciencias} aoFechar={() => setCiencias(null)} />
    </section>
  );
}
