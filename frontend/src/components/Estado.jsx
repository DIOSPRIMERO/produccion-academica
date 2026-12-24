// Etiqueta de color según el estado de la producción
function Estado({ estado }) {
  const estilos = {
    publicado: { clase: "text-bg-success", texto: "Publicado" },
    revision: { clase: "text-bg-warning", texto: "En revisión" },
    borrador: { clase: "text-bg-secondary", texto: "Borrador" },
  };

  const estilo = estilos[estado] || { clase: "text-bg-light", texto: estado };

  return <span className={"badge " + estilo.clase}>{estilo.texto}</span>;
}

export default Estado;
