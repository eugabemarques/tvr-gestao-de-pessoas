/** Histórico de embarques e folgas, com exportação (aba Histórico de Embarques). */
import { useState } from "react";
import { FiltroSetor } from "../componentes/Comuns";
import { doSetor } from "../dominio/documentos";
import { DATA_MAX, fmt, iso, toDay } from "../dominio/datas";
import { dadosHistorico } from "../dominio/escala";
import { planilhaHistorico } from "../dominio/exportacao";
import { porNome, unesc } from "../dominio/texto";
import { AGORA, T, toast, useEstado } from "../loja";
import { baixar } from "../servidor/api";

export function Historico({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const [hpes, setHpes] = useState("all");
  const [hde, setHde] = useState("");
  const [hate, setHate] = useState(iso(AGORA));
  // filtro por setor: "" = todos; vale para a tabela e para o Excel e o PDF
  const [hset, setHset] = useState("");

  const todosComEscala = porNome(S.people).filter((p) => p.embark != null);
  const comEscala = todosComEscala.filter((p) => doSetor(hset, p));
  const pesEf = hpes === "all" || comEscala.some((p) => String(p.id) === hpes) ? hpes : "all";
  const dados = () => dadosHistorico(S, pesEf, hde ? toDay(hde) : null, hate ? toDay(hate) : T).filter((r) => doSetor(hset, r.p));
  const R = dados();

  const excel = async () => {
    let XLSX: typeof import("xlsx");
    try {
      XLSX = await import("xlsx");
    } catch {
      toast("A biblioteca de planilhas não carregou. Verifique a conexão.");
      return;
    }
    const wb = XLSX.utils.book_new();
    planilhaHistorico(S, dados()).forEach(([nome, linhas]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome));
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
    baixar("historico-embarques.xlsx", new Blob([buf]), () => toast("Não foi possível baixar o arquivo."));
  };

  const pdf = async () => {
    let arq: Blob;
    try {
      const { gerarHistoricoPdf } = await import("../dialogos/historicoPdf");
      arq = await gerarHistoricoPdf(S, dados(), T, hde ? toDay(hde) : null, hate ? toDay(hate) : T);
    } catch {
      toast("A biblioteca de PDF não carregou. Verifique a conexão.");
      return;
    }
    baixar("historico-embarques.pdf", arq, () => toast("Não foi possível baixar o arquivo."));
  };

  return (
    <section className="panel" aria-labelledby="t-hi" hidden={oculto}>
      <h2 id="t-hi">Histórico e exportação</h2>
      <div className="g2">
        <div className="g2">
        <FiltroSetor id="hsetor" valor={hset} aoMudar={setHset} pessoas={todosComEscala} />
        <label>
          Colaborador
          <select id="hpes" value={pesEf} onChange={(e) => setHpes(e.target.value)}>
            <option value="all">{hset ? "Todos do setor" : "Todos os colaboradores"}</option>
            {comEscala.map((p) => (
              <option key={p.id} value={p.id}>
                {unesc(p.name)}
              </option>
            ))}
          </select>
        </label>
        </div>
        <div className="g2">
          <label>
            De (opcional)
            <input type="date" max={DATA_MAX} id="hde" value={hde} onChange={(e) => setHde(e.target.value)} />
          </label>
          <label>
            Até
            <input type="date" max={DATA_MAX} id="hate" value={hate} onChange={(e) => setHate(e.target.value || iso(AGORA))} />
          </label>
        </div>
      </div>
      <div className="scroll" id="hres">
        {R.length ? (
          <table>
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Período</th>
                <th>Dias a bordo</th>
                <th>Dobra</th>
                <th>Translado</th>
                <th>Stand-by</th>
                <th>Dias trabalhados</th>
                <th>Dias de folga</th>
              </tr>
            </thead>
            <tbody>
              {R.map((r) => (
                <tr key={r.p.id}>
                  <td>
                    <b>{unesc(r.p.name)}</b>
                  </td>
                  <td>{fmt(r.de) + " a " + fmt(r.ate)}</td>
                  <td>{r.ab}</td>
                  <td>{r.dob}</td>
                  <td>{r.tr}</td>
                  <td>{r.sb}</td>
                  <td>
                    <b>{r.ab + r.tr + r.sb}</b>
                  </td>
                  <td>{r.fo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">{hset ? "Nenhum colaborador com escala neste setor." : "Nenhum colaborador com escala."}</p>
        )}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button id="hxls" type="button" onClick={excel}>
          Baixar Excel
        </button>
        <button className="ghost" id="hpdf" type="button" onClick={pdf}>
          Baixar PDF
        </button>
      </div>
      <p className="mute" style={{ marginTop: 10 }}>
        Dias trabalhados = dias a bordo + dias de translado + dias de stand-by. Translado e stand-by não geram folga, e o stand-by não conta como dobra. Períodos “Registrados” vieram de embarques lançados no sistema; “Previstos” seguem a escala padrão (translado de ida no dia anterior ao embarque) e ainda não foram confirmados.
      </p>
    </section>
  );
}
