/**
 * Comunicados (só Acesso total): avisos e aniversários que aparecem no Portal TOVERI e quem já deu ciência.
 * Os dados e as regras (quando um aviso está no ar, ciência uma vez por pessoa) ficam no servidor
 * (Comunicados.cs); o portal lê pela rota /api/portal/comunicados com o login Microsoft de cada pessoa.
 */
import { useCallback, useEffect, useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { DocumentoCiencia } from "../dialogos/DocumentoCiencia";
import { SETORES } from "../dominio/documentos";
import { diaIso } from "../dominio/datas";
import { T, toast } from "../loja";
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
function EditarComunicado({ alvo, aoFechar, aoSalvar }: { alvo: { c: Comunicado | null; tipo?: Form["tipo"] } | null; aoFechar: () => void; aoSalvar: () => void }) {
  const [f, setF] = useState<Form>(VAZIO);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!alvo) return;
    setF(alvo.c ? doComunicado(alvo.c) : { ...VAZIO, tipo: alvo.tipo ?? "aviso" });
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


/** Quem deu ciência num aviso, com opção de imprimir ou salvar em PDF. */
function Ciencias({ id, emitente, aoFechar }: { id: string | null; emitente: string; aoFechar: () => void }) {
  const [doc, setDoc] = useState(false);
  const [dados, setDados] = useState<{ comunicado: Comunicado; ciencias: CienciaComunicado[] } | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setDados(null);
    setDoc(false);
    setErro("");
    if (!id) return;
    cienciasComunicado(id)
      .then(setDados)
      .catch((x: unknown) => setErro(x instanceof Error ? x.message : "Não foi possível carregar."));
  }, [id]);

  const n = dados?.ciencias.length ?? 0;
  return (
    <>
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
        <button type="button" className="ghost" id="cie-imprimir" disabled={!n} onClick={() => setDoc(true)}>
          Imprimir / PDF
        </button>
        <button type="button" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Dialogo>
    <DocumentoCiencia dados={doc ? dados : null} emitente={emitente} aoFechar={() => setDoc(false)} />
    </>
  );
}

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Próxima data (aaaa-mm-dd) em que o aniversário aparece no portal. */
function proximaData(c: Comunicado, hoje: string): string {
  if (!c.anual) return c.publicar;
  const md = c.publicar.slice(5), ano = +hoje.slice(0, 4);
  return (md >= hoje.slice(5) ? ano : ano + 1) + "-" + md;
}

export function Comunicados({ oculto, emitente }: { oculto: boolean; emitente: string }) {
  const [lista, setLista] = useState<ComunicadoAdmin[] | null>(null);
  const [erro, setErro] = useState("");
  const [editar, setEditar] = useState<{ c: Comunicado | null; tipo?: Form["tipo"] } | null>(null);
  const [ciencias, setCiencias] = useState<string | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const [aba, setAba] = useState<"no ar" | "agendado" | "expirado">("no ar");
  const [inteiros, setInteiros] = useState<string[]>([]);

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

  const avisos = (lista || []).filter((a) => a.comunicado.tipo === "aviso"), hoje = diaIso(T);
  const da = (k: string) => avisos.filter((a) => a.situacao === k);
  const niver = (lista || []).filter((a) => a.comunicado.tipo === "aniversario").map((a) => ({ a, d: proximaData(a.comunicado, hoje) })).sort((x, y) => x.d.localeCompare(y.d));
  const vem = niver.filter((x) => x.a.situacao !== "passou"), foi = niver.filter((x) => x.a.situacao === "passou");
  const ver = da(aba).sort((x, y) => +y.comunicado.fixado - +x.comunicado.fixado || (aba === "agendado" ? 1 : -1) * x.comunicado.publicar.localeCompare(y.comunicado.publicar));
  const VAZ = { "no ar": "Nenhum aviso no ar agora.", agendado: "Nenhum aviso agendado.", expirado: "Nenhum aviso encerrado." };
  const acoes = (c: Comunicado) => apagando === c.id ? (
    <>
      <button type="button" className="m-del" onClick={() => void excluir(c.id)}>Excluir do portal</button>
      <button type="button" onClick={() => setApagando(null)}>Manter</button>
    </>
  ) : (
    <>
      <button type="button" onClick={() => setEditar({ c })}>Editar</button>
      <button type="button" onClick={() => setApagando(c.id)}>Excluir</button>
    </>
  );
  const linhaNiver = ({ a, d }: (typeof niver)[number]) => {
    const c = a.comunicado;
    return (
      <li key={c.id}>
        <div className="m-nv">
          <span className={"r-dt" + (d === hoje ? " m-hj" : "")}><b>{d.slice(8, 10)}</b>{MES[+d.slice(5, 7) - 1]}</span>
          <span className="f-n"><b>{c.nome}</b><small>{[c.setor, d === hoje && a.situacao !== "passou" ? "é hoje" : c.anual ? "todo ano" : "só em " + d.slice(0, 4)].filter(Boolean).join(", ")}</small></span>
        </div>
        <div className="m-ac">{acoes(c)}</div>
      </li>
    );
  };
  return (
    <section id="comunicados" hidden={oculto}>
      <div className="m-top">
        <div className="r-ab" role="group" aria-label="Avisos">
          {([["no ar", "No ar"], ["agendado", "Agendados"], ["expirado", "Encerrados"]] as const).map(([k, t]) => (
            <button type="button" key={k} aria-pressed={aba === k} onClick={() => { setAba(k); setApagando(null); }}>{t} <em>{da(k).length}</em></button>
          ))}
        </div>
        <button type="button" id="novocom" onClick={() => setEditar({ c: null })}>Novo aviso</button>
      </div>
      {erro ? <p className="ferr" role="alert">{erro}</p> : null}
      <div className="m-gr">
        <div className="m-av">
          {lista === null && !erro ? <p className="mute">Carregando…</p> : null}
          {ver.map((a) => {
            const c = a.comunicado, longo = c.texto.length > 220, tudo = inteiros.includes(c.id);
            return (
              <article className="panel m-c" key={c.id} data-id={c.id}>
                <div className="m-tg"><span>{c.categoria}</span>{c.fixado ? <span className="m-fx">Fixado no topo</span> : null}</div>
                <h3>{c.titulo}</h3>
                <p className={"m-tx" + (longo && !tudo ? " m-cor" : "")}>{c.texto}</p>
                {longo ? <button type="button" className="linkb" onClick={() => setInteiros((l) => (tudo ? l.filter((x) => x !== c.id) : [...l, c.id]))}>{tudo ? "Mostrar menos" : "Ler tudo"}</button> : null}
                <p className="m-qd">
                  {aba === "agendado" ? "Entra no ar em " + dataHoraBr(c.publicar) : "No ar desde " + dataHoraBr(c.publicar).slice(0, 10)}
                  {c.expira ? (aba === "expirado" ? ", saiu em " : ", sai depois de ") + dataBr(c.expira) : ""}
                  {". Por " + (c.autor || a.criadoPor) + "."}
                  {a.atualizadoPor && a.atualizadoEm ? " Editado por " + a.atualizadoPor + " em " + dataHoraBr(a.atualizadoEm).slice(0, 10) + "." : ""}
                </p>
                <div className="m-pe">
                  {aba === "agendado" ? <span /> : (
                    <button type="button" className="m-ci" onClick={() => setCiencias(c.id)}>{a.ciencias ? <><b>{a.ciencias}</b>{a.ciencias === 1 ? "pessoa confirmou" : "pessoas confirmaram"}</> : "Ninguém confirmou ainda"}</button>
                  )}
                  <div className="m-ac">{acoes(c)}</div>
                </div>
              </article>
            );
          })}
          {lista && !ver.length ? <p className="panel empty m-vz">{VAZ[aba]}</p> : null}
        </div>
        <section className="panel m-an" aria-labelledby="m-tn">
          <div className="m-ah"><h2 id="m-tn">Aniversários</h2><button type="button" onClick={() => setEditar({ c: null, tipo: "aniversario" })}>Adicionar</button></div>
          {vem.length ? <ul>{vem.map(linhaNiver)}</ul> : <p className="empty">Nenhum aniversário cadastrado.</p>}
          {foi.length ? <details><summary>{"Já passaram (" + foi.length + ")"}</summary><ul>{foi.map(linhaNiver)}</ul></details> : null}
        </section>
      </div>
      <p className="m-ex">Tudo daqui aparece em Avisos, no Portal TOVERI. A confirmação de leitura é feita por cada pessoa no portal.</p>
      <EditarComunicado alvo={editar} aoFechar={() => setEditar(null)} aoSalvar={carregar} />
      <Ciencias emitente={emitente} id={ciencias} aoFechar={() => setCiencias(null)} />
    </section>
  );
}
