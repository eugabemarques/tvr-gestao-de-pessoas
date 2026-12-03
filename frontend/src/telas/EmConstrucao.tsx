/** Telas que ainda serão desenvolvidas (Folha de Ponto, Timesheet, Projetos): só o aviso "Em construção". */
import { IcObra } from "../componentes/Icones";

export function EmConstrucao({ oculto, id, titulo }: { oculto: boolean; id: string; titulo: string }) {
  return (
    <section className="panel em-construcao" aria-labelledby={"t-" + id} hidden={oculto}>
      <div className="obra-ic">
        <IcObra />
      </div>
      <h2 id={"t-" + id}>EM CONSTRUÇÃO</h2>
      <p className="mute">{"A tela " + titulo + " está sendo preparada e ficará disponível em breve."}</p>
    </section>
  );
}
