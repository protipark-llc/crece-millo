# Cambios

## Fase 1 · Flujos visuales: lienzo y motor (diciembre de 2026)

Sección nueva **Comunidad → Flujos**, visible solo en las cuentas de `FLUJOS_CUENTAS`.

**Qué se puede hacer ahora**

- Armar el proceso de la tienda con bloques: arrastrar, conectar, duplicar, plegar por fases, deshacer y volver a una versión anterior.
- Darle Play a todo, desde un bloque o a un solo bloque; pausar, detener y simular sin guardar nada.
- Obtener el precio con la fórmula de la marca, aprobarlo y guardarlo en la ficha del Co-Piloto. Si cambia el costo, todo lo que depende de él queda en morado y la aprobación se vuelve a pedir.

**Bloques que funcionan:** Marca, Proveedor Dropi (manual), Costos y precio, Oferta y kits, Aprobación, Entrada manual y Condición. Los demás aparecen como «Aún no disponible» con la fase en que llegan; nunca muestran resultados inventados.

**Límites de esta fase**

- Ningún bloque usa IA ni se conecta con Dropi o Shopify: el costo de IA es siempre cero.
- Los supuestos de la fórmula son estimados hasta tener pedidos reales.
- Con varios envíos se repiten flete fijo y devolución; es una aproximación.

**Base de datos:** la migración `0006_flujos` solo crea tablas. Cómo deshacerla está al inicio del archivo.
