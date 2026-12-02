/**
 * Avisos de vencimento por e-mail (só Acesso total): quem recebe (todos os setores ou por setor), prévia dos
 * e-mails de hoje, envio de teste para quem está usando e os últimos envios. A regra e o envio ficam no servidor
 * (AvisosEmail.cs); aqui só se configura e confere.
 */
import { useEffect, useState } from "react";
import { Dialogo } from "../componentes/Comuns";
import { SETORES } from "../dominio/documentos";
import { toast } from "../loja";
import { obterAvisosEmail, salvarAvisosEmail, testarAvisosEmail, type ConfigAvisosEmail, type DestinatariosAvisos } from "../servidor/api";

const TODOS = "_todos";

/** Texto do campo → lista de e-mails (separados por linha, vírgula, ponto e vírgula ou espaço). */
export const listaEmails = (s: string): string[] => [...new Set(s.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];

function paraTexto(d: DestinatariosAvisos): Record<string, string> {
  const t: Record<string, string> = { [TODOS]: d.todos.join("\n") };
  for (const k of Object.keys(SETORES)) t[k] = (d.setores[k] || []).join("\n");
  return t;
}

export function AvisosEmail({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const [cfg, setCfg] = useState<ConfigAvisosEmail | null>(null);
  const [texto, setTexto] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const carregar = async () => {
    try {
      const c = await obterAvisosEmail();
      setCfg(c);
      setTexto(paraTexto(c.destinatarios));
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  };
  useEffect(() => {
    if (aberto) void carregar();
  }, [aberto]);

  const salvar = async () => {
    setOcupado(true);
    try {
      const setores: Record<string, string[]> = {};
      for (const k of Object.keys(SETORES)) setores[k] = listaEmails(texto[k] || "");
      await salvarAvisosEmail({ todos: listaEmails(texto[TODOS] || ""), setores });
      toast("Destinatários dos avisos salvos.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  };

  const teste = async () => {
    setOcupado(true);
    try {
      const r = await testarAvisosEmail();
      toast("E-mail de teste enviado para " + r.enviado + " (" + r.itens + (r.itens === 1 ? " item)." : " itens)."));
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar o teste.");
    } finally {
      setOcupado(false);
    }
  };

  const campo = (k: string, rotulo: string, dica: string) => (
    <label key={k}>
      {rotulo}
      <span className="mute aviso-dica">{dica}</span>
      <textarea
        id={"aem-" + k}
        rows={3}
        spellCheck={false}
        placeholder={"nome@" + (cfg?.dominio || "toveri.com.br")}
        value={texto[k] || ""}
        onChange={(e) => setTexto((t) => ({ ...t, [k]: e.target.value }))}
      />
    </label>
  );

  const nItens = cfg ? new Set(cfg.previa.flatMap((m) => m.itens.map((i) => i.colaborador + "|" + i.curso))).size : 0;

  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} rotulo="t-aem" className="panel dlg dlg-avisos">
      <h2 id="t-aem">Avisos por e-mail</h2>
      <p className="mute" style={{ marginTop: 0 }}>
        Todo dia, a partir das {cfg?.hora ?? 10}h, cada pessoa abaixo recebe um e-mail com os cursos, ASO e Norueguês dos setores que acompanha que vencem em 90, 60,
        30, 15 ou 7 dias, vencem no dia ou já venceram (depois de vencido, um aviso por semana até ser renovado). Sem nada nesses marcos, não sai e-mail.
      </p>
      {cfg && !cfg.remetente ? (
        <p className="ferr" id="aem-desligado">
          Envio ainda desligado no servidor (falta configurar a caixa remetente). Dá para cadastrar os destinatários e ver a prévia.
        </p>
      ) : cfg ? (
        <p className="mute" id="aem-remetente">
          Enviado por <b>{cfg.remetente}</b>.
        </p>
      ) : null}
      {erro ? (
        <p className="ferr" role="alert">
          {erro}
        </p>
      ) : null}
      {cfg ? (
        <>
          <div className="g2 aviso-campos">
            {campo(TODOS, "Todos os setores", "Recebe os avisos de todos os colaboradores")}
            {Object.entries(SETORES).map(([k, s]) => campo(k, s.nome, "Só colaboradores do setor " + s.nome))}
          </div>
          <p className="mute" style={{ fontSize: 12 }}>
            Um e-mail por linha (ou separados por vírgula). Só e-mails @{cfg.dominio}.
          </p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button type="button" id="aem-salvar" disabled={ocupado} onClick={() => void salvar()}>
              Salvar destinatários
            </button>
            <button type="button" className="ghost" id="aem-teste" disabled={ocupado || !cfg.remetente} onClick={() => void teste()} title="Envia para você a lista de hoje completa">
              Enviar teste para mim
            </button>
            <button type="button" className="ghost" onClick={aoFechar}>
              Fechar
            </button>
          </div>

          <h3 style={{ marginTop: 22 }}>Prévia de hoje ({cfg.hoje})</h3>
          {cfg.previa.length ? (
            <>
              <p className="mute" id="aem-previa-resumo">
                {cfg.previa.length + (cfg.previa.length === 1 ? " e-mail, " : " e-mails, ") + nItens + (nItens === 1 ? " item." : " itens.")}
              </p>
              <div className="scroll">
                <table id="aem-previa">
                  <thead>
                    <tr>
                      <th>Para</th>
                      <th>Itens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cfg.previa.map((m) => (
                      <tr key={m.para}>
                        <td>{m.para}</td>
                        <td>
                          {m.itens.map((i, j) => (
                            <div key={j}>
                              <b>{i.colaborador}</b> · {i.curso} · <span className="mute">{i.situacao}</span>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="mute">Nenhum e-mail hoje: nada nos marcos de aviso (ou ninguém cadastrado para os setores com vencimento).</p>
          )}

          {cfg.envios.length ? (
            <>
              <h3 style={{ marginTop: 22 }}>Últimos envios</h3>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Dia</th>
                      <th>Para</th>
                      <th>Itens</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cfg.envios.map((e, i) => (
                      <tr key={i}>
                        <td>{e.dia}</td>
                        <td>{e.para}</td>
                        <td>{e.itens}</td>
                        <td>{e.situacao === "enviado" ? "Enviado" : "Erro" + (e.erro ? ": " + e.erro : "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      ) : !erro ? (
        <p className="mute">Carregando…</p>
      ) : null}
    </Dialogo>
  );
}
