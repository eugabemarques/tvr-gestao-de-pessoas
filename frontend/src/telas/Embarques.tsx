/** Embarques: registrar embarque, histórico com exportação e Equipe hoje. */
import { useState } from "react";
import { useAcoes } from "../acoes";
import { Chip, FiltroSetor } from "../componentes/Comuns";
import { doSetor } from "../dominio/documentos";
import { DATA_MAX, diaIso, fmt, iso, toDay } from "../dominio/datas";
import { barco, cycle, dadosHistorico, emFerias, erroIda, erroNovoEmbarque, escalaLivre, folgasNaoGozadas, fmtProximo, idaDasDatas, nomeBarco, pessoa, podeDarDobra, previaRegistro, registrarEmbarque, SB_MAX, TI_PADRAO, TV_PADRAO } from "../dominio/escala";
import { planilhaHistorico } from "../dominio/exportacao";
import { porNome, unesc } from "../dominio/texto";
import { AGORA, loja, T, toast, useEstado } from "../loja";
import { baixar } from "../servidor/api";

export function RegistrarEmbarque({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const [pid, setPid] = useState("");
  const [bsel, setBsel] = useState("");
  const [tocado, setTocado] = useState(false);
  const [data, setData] = useState(iso(AGORA));
  // Translado de ida: null = padrão (dia anterior ao embarque). Os dias a bordo seguem a escala do colaborador e a
  // volta fica no último dia a bordo; dias, dobra e volta diferentes se ajustam na ficha do colaborador (aba Embarques).
  const [ida, setIda] = useState<string | null>(null);
  // Stand-by: dias em terra entre o translado de ida e o embarque (trabalhados, sem folga e fora da dobra).
  const [sbTxt, setSbTxt] = useState("0");
  // Escala livre (Geólogos de Poço): o RH informa os dias a bordo de cada embarque.
  const [diasTxt, setDiasTxt] = useState("");
  // o aviso de sobreposição só aparece depois que a pessoa mexe no formulário (ao abrir, a data padrão é hoje)
  const [mexeu, setMexeu] = useState(false);

  // escala livre entra mesmo sem nenhum embarque ainda: o primeiro pode ser registrado aqui
  const comEscala = porNome(S.people).filter((p) => p.embark != null || escalaLivre(p));
  const pidEf = comEscala.some((p) => String(p.id) === pid) ? pid : comEscala.length ? String(comEscala[0].id) : "";
  const pp = pessoa(S, pidEf);
  const barcoEf = tocado ? (bsel === "" || barco(S, +bsel) ? bsel : "") : pp && barco(S, pp.boat) ? String(pp.boat) : "";

  const livre = escalaLivre(pp);
  const diasLivre = parseInt(diasTxt) || 0;
  const d = toDay(data || iso(AGORA)),
    n = livre ? Math.max(1, diasLivre) : pp?.base || 42;
  const sb = sbTxt.trim() === "" ? 0 : Number(sbTxt);
  const sbOk = Number.isInteger(sb) && sb >= 0 && sb <= SB_MAX ? sb : 0;
  const idaEf = ida ?? diaIso(d - sbOk - TI_PADRAO);
  const ti = idaDasDatas(d, idaEf ? toDay(idaEf) : null, sb),
    tv = TV_PADRAO;
  const erroTr = erroIda(ti, sb);
  const r = previaRegistro(d, n, erroTr ? TI_PADRAO : ti, tv, erroTr ? 0 : sb, livre);
  // sobreposição com outro embarque registrado ou com folga compensatória
  const erroSob = pp && !erroTr ? erroNovoEmbarque(S, pp.id, d, n, ti, tv, sb) : null;
  // convocação antecipada: começa durante a folga do embarque anterior, e o que sobra da folga vira não gozada
  const naoGozada =
    pp && !erroTr && !erroSob
      ? folgasNaoGozadas(pp, (S.hist || []).filter((h) => !(h.pid === pp.id && h.ini === d)).concat([{ pid: pp.id, ini: d, dias: n, ti, tv, sb }])).find((x) => x.convocacao === d)
      : undefined;

  const salvar = () => {
    setMexeu(true);
    const p = pessoa(S, pidEf);
    if (!p || !data) {
      toast("Informe colaborador e data de embarque.");
      return;
    }
    if (erroTr || erroSob) {
      toast((erroTr || erroSob) as string);
      return;
    }
    if (livre && (diasLivre < 1 || diasLivre > 120)) {
      toast("Informe os dias a bordo deste embarque (de 1 a 120).");
      document.getElementById("tdias")?.focus();
      return;
    }
    loja.mutar((E) => registrarEmbarque(E, p.id, toDay(data), n, barcoEf ? +barcoEf : null, ti, tv, sb));
    setTocado(false);
    setIda(null);
    setSbTxt("0");
    setDiasTxt("");
    setMexeu(false);
    toast("Registro salvo para " + unesc(p.name) + "." + (naoGozada ? " " + naoGozada.dias + (naoGozada.dias > 1 ? " dias" : " dia") + " de folga não gozada entraram no saldo a compensar." : ""));
  };

  return (
    <section className="panel" aria-labelledby="t-reg" hidden={oculto}>
      <h2 id="t-reg">Registrar embarque</h2>
      <div className="reg">
        <div>
          <label>
            Colaborador
            <select
              id="pessoa"
              value={pidEf}
              onChange={(e) => {
                setPid(e.target.value);
                setTocado(false);
                setMexeu(true);
              }}
            >
              {comEscala.map((p) => (
                <option key={p.id} value={p.id}>
                  {unesc(p.name)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Barco
            <select
              id="barco"
              value={barcoEf}
              onChange={(e) => {
                setBsel(e.target.value);
                setTocado(true);
              }}
            >
              <option value="">Sem barco definido</option>
              {porNome(S.boats).map((b) => (
                <option key={b.id} value={b.id}>
                  {unesc(b.name)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Translado de ida
            <input type="date" max={DATA_MAX} id="tida" value={idaEf} onChange={(e) => (setIda(e.target.value), setMexeu(true))} />
          </label>
          <label>
            Stand-by (dias)
            <input
              type="number"
              min="0"
              max={SB_MAX}
              id="tsb"
              value={sbTxt}
              onChange={(e) => {
                setSbTxt(e.target.value);
                setMexeu(true);
              }}
            />
          </label>
          <label>
            Data de embarque
            <input type="date" max={DATA_MAX} id="data" value={data} onChange={(e) => (setData(e.target.value), setMexeu(true))} />
          </label>
          {livre ? (
            <label>
              Dias a bordo
              <input type="number" min="1" max="120" id="tdias" value={diasTxt} placeholder="Ex.: 28" onChange={(e) => setDiasTxt(e.target.value)} />
            </label>
          ) : null}
          <p className="mute" style={{ margin: "-4px 0 10px", fontSize: 13 }}>
            {livre
              ? "Escala livre: informe os dias a bordo deste embarque. Não há folga calculada; depois do embarque o colaborador fica aguardando embarque até o próximo registro. Translado de ida padrão no dia anterior ao embarque."
              : "Padrão: translado de ida no dia anterior ao embarque e " +
                n +
                " dias a bordo (escala do colaborador). Stand-by: dias em terra entre o translado e o embarque; contam como trabalhados, mas não geram folga nem contam como dobra. Depois da folga, o colaborador fica aguardando embarque até o próximo registro (nenhum embarque é criado sozinho). Outros ajustes: ficha do colaborador, aba Embarques."}
          </p>
          {erroTr || (mexeu && erroSob) ? (
            <p className="ferr" role="alert">
              {erroTr || erroSob}
            </p>
          ) : null}
          {naoGozada ? (
            <p className="nota-ng" id="r-naogozada">
              {"Convocação antecipada: o translado de ida (" +
                fmt(naoGozada.ida) +
                ") cai na folga do embarque de " +
                fmt(naoGozada.embarque) +
                ", que iria até " +
                fmt(naoGozada.folgaFim) +
                ". " +
                naoGozada.dias +
                (naoGozada.dias > 1 ? " dias" : " dia") +
                " de folga não gozada vão para o saldo a compensar (ficha do colaborador, aba Embarques)."}
            </p>
          ) : null}
          <button id="salvar" onClick={salvar}>
            Salvar registro
          </button>
        </div>
        <div className="res" aria-live="polite">
          <h3 id="r-folga">{n + " dias"}</h3>
          <p>
            {(livre ? "a bordo (escala livre, sem folga calculada) · " : "dias de folga conquistados (1 dia de folga para cada dia a bordo) · ") +
              r.trabalhados +
              " dias trabalhados" +
              (r.translado || r.standBy ? ", com " + [r.translado ? r.translado + " de translado" : "", r.standBy ? r.standBy + " de stand-by" : ""].filter(Boolean).join(" e ") : "")}
          </p>
          <div className="track" id="r-track">
            {r.inicioStandBy > r.ida ? (
              <div className="t3" style={{ flex: Math.max(3, r.inicioStandBy - r.ida) }} title={"Translado de ida · " + (r.inicioStandBy - r.ida) + (r.inicioStandBy - r.ida > 1 ? " dias" : " dia")}>
                ⇢
              </div>
            ) : null}
            {r.inicio > r.inicioStandBy ? (
              <div className="t3 tsb" style={{ flex: Math.max(4, r.inicio - r.inicioStandBy) }} title={"Stand-by · " + (r.inicio - r.inicioStandBy) + (r.inicio - r.inicioStandBy > 1 ? " dias" : " dia")}>
                {"SB " + (r.inicio - r.inicioStandBy)}
              </div>
            ) : null}
            <div className="t1" style={{ flex: n }}>
              {"A bordo · " + n + " dias"}
            </div>
            {r.volta > r.ultimoBordo ? (
              <div className="t3" style={{ flex: Math.max(3, r.volta - r.ultimoBordo) }} title={"Translado de volta · " + (r.volta - r.ultimoBordo) + (r.volta - r.ultimoBordo > 1 ? " dias" : " dia")}>
                ⇠
              </div>
            ) : null}
            {livre ? null : (
              <div className="t2" style={{ flex: n }}>
                {"Folga · " + n + " dias"}
              </div>
            )}
          </div>
          <div className="dates" id="r-dates">
            <span>{fmt(r.ida)}</span>
            {livre ? <span>{fmt(r.volta)}</span> : <span>{fmt(r.inicioFolga)}</span>}
            {livre ? null : <span>{fmt(r.ultimoFolga)}</span>}
          </div>
          <div className="facts" id="r-facts">
            <div className="tr">
              <b>{fmt(r.ida)}</b>
              <span>Translado de ida</span>
            </div>
            {r.standBy ? (
              <div className="tr">
                <b>{fmt(r.inicioStandBy) + (r.standBy > 1 ? " a " + fmt(r.inicio - 1) : "")}</b>
                <span>{"Stand-by · " + r.standBy + (r.standBy > 1 ? " dias" : " dia")}</span>
              </div>
            ) : null}
            <div>
              <b>{fmt(r.inicio)}</b>
              <span>Embarque</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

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

export function EquipeHoje({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const { abrirDobra } = useAcoes();
  const [eset, setEset] = useState("");
  const comEscala = porNome(S.people).filter((p) => p.embark != null);
  const cy = comEscala.filter((p) => doSetor(eset, p)).map((p) => ({ p, c: cycle(p, T, S.hist, S.comp) }));
  return (
    <section className="panel" aria-labelledby="t-eq" hidden={oculto}>
      <h2 id="t-eq">Equipe hoje</h2>
      <div className="filtro-setor">
        <FiltroSetor id="esetor" valor={eset} aoMudar={setEset} pessoas={comEscala} />
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Situação</th>
              <th>Ciclo</th>
              <th>Próximo embarque</th>
              <th>Dobra</th>
            </tr>
          </thead>
          <tbody id="equipe">
            {cy.map(({ p, c }) => {
              const fe = emFerias(p, T);
              const chip = fe ? (
                <Chip k="vac">{"Férias até " + fmt(p.fFim as number)}</Chip>
              ) : c.st === "aboard" ? (
                <Chip k="sea">{"A bordo · dia " + c.day + " de " + c.L + (c.dobra ? " · dobra +" + c.dobra : "")}</Chip>
              ) : c.st === "transit" ? (
                <Chip k="warn">{c.sentido === "ida" ? "Translado de ida · embarca em " + fmt(c.next) : c.livre ? "Translado de volta" : "Translado de volta · folga a partir de " + fmt(c.e.folgaIni)}</Chip>
              ) : c.st === "standby" ? (
                <Chip k="warn">{"Stand-by · dia " + c.day + " · embarca em " + fmt(c.next)}</Chip>
              ) : c.st === "comp" && c.comp ? (
                <Chip k="ok">{"Folga compensatória · dia " + c.day + " de " + c.comp.dias + (Number.isFinite(c.next) ? " · embarca em " + fmt(c.next) : "")}</Chip>
              ) : c.st === "wait" ? (
                <Chip k="warn">{"Aguardando embarque" + (Number.isFinite(c.next) ? " · embarca em " + fmt(c.next) : "")}</Chip>
              ) : c.st === "rest" ? (
                <Chip k="ok">{"Folga" + (c.pos > 0 ? " · dia " + c.day + " de " + c.L : "") + (Number.isFinite(c.next) ? " · embarca em " + fmt(c.next) : "")}</Chip>
              ) : (
                <Chip k="warn">{"Embarca em " + c.days + " dias"}</Chip>
              );
              return (
                <tr key={p.id}>
                  <td>
                    <b>{unesc(p.name)}</b>
                    <div className="mute">{[unesc(p.role), unesc(nomeBarco(S, p.boat)) || "sem barco"].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>{chip}</td>
                  <td>
                    <div className="bar">{c.st === "future" || (c.pos === 0 && c.st !== "transit") ? null : <i style={{ left: (c.pos / c.tot) * 100 + "%" }} />}</div>
                  </td>
                  <td>
                    {fmtProximo(c.next)}
                    <div className="mute">{Number.isFinite(c.days) ? "em " + c.days + " dias" : "não registrado"}</div>
                  </td>
                  <td>
                    {podeDarDobra(c) && !fe ? (
                      <button className="ghost" onClick={() => abrirDobra(p.id)}>
                        Dobra
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {cy.length ? null : (
              <tr>
                <td colSpan={5} className="empty">
                  {eset ? "Ninguém com escala neste setor." : "Ninguém com escala."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
