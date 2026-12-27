/**
 * @file src/i18n/locales/unionesFirmes.ts
 * @description Avisos de "uniones firmes" de Dividir para imprimir (profundidad del conector acortada
 * para dejar la pared mínima, unión débil para su sección y por qué una unión quedó sin conector), en los 6 idiomas. Se mezclan en cada
 * diccionario de `translations.ts` y `locales/*.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

export const UNIONES_FIRMES_ES = {
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.depth': 'La unión {label} ({a}–{b}) quedó sin conector: una de las dos piezas no tiene fondo suficiente para el conector y su pared.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.near-cuts': 'La unión {label} ({a}–{b}) quedó sin conector: cerca de los otros cortes no queda sección libre para uno.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.no-room': 'La unión {label} ({a}–{b}) quedó sin conector: no se encontró en la cara un lugar con fondo y con pared suficiente hacia el exterior y los conectores vecinos. Prueba con un conector más corto o más angosto, o mueve el corte.',
  'engineWarning.SPLIT_JOINT_PARTIAL_GLUE.uncovered': 'En la unión {label} ({a}–{b}), {glued} de {total} partes de la cara quedaron sin conector: esas partes son solo para pegar.',
  'engineWarning.SPLIT_CONNECTOR_DEPTH_REDUCED': 'En la unión {label} ({a}–{b}) el conector entra {depth} mm en vez de {requested} mm: más hondo no deja la pared mínima hacia el exterior.',
  'engineWarning.SPLIT_JOINT_WEAK': 'La unión {label} ({a}–{b}) queda débil para su sección: los conectores ({count}) cubren el {area} % del contacto. Pégala además o mueve el corte a una zona más ancha.',
};

export const UNIONES_FIRMES_EN = {
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.depth': 'Joint {label} ({a}–{b}) has no connector: one of the two parts is not deep enough for the connector and its wall.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.near-cuts': 'Joint {label} ({a}–{b}) has no connector: too close to the other cuts, its section has no free space for one.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.no-room': 'Joint {label} ({a}–{b}) has no connector: no spot was found on the face with enough depth and enough wall to the outside and to neighboring connectors. Try a shorter or narrower connector, or move the cut.',
  'engineWarning.SPLIT_JOINT_PARTIAL_GLUE.uncovered': 'In joint {label} ({a}–{b}), {glued} of {total} areas of the face have no connector: those areas are glue-only.',
  'engineWarning.SPLIT_CONNECTOR_DEPTH_REDUCED': 'At joint {label} ({a}–{b}) the connector goes {depth} mm deep instead of {requested} mm: any deeper would not leave the minimum wall to the outside.',
  'engineWarning.SPLIT_JOINT_WEAK': 'Joint {label} ({a}–{b}) is weak for its section: its connectors ({count}) cover {area} % of the contact. Glue it as well or move the cut to a wider area.',
};

export const UNIONES_FIRMES_DE = {
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.depth': 'Verbindung {label} ({a}–{b}) hat keinen Verbinder: eines der beiden Teile ist nicht tief genug für den Verbinder und seine Wand.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.near-cuts': 'Verbindung {label} ({a}–{b}) hat keinen Verbinder: so nah an den anderen Schnitten bleibt im Querschnitt kein Platz dafür.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.no-room': 'Verbindung {label} ({a}–{b}) hat keinen Verbinder: auf der Fläche wurde keine Stelle mit genug Tiefe und genug Wand nach außen und zu den benachbarten Verbindern gefunden. Versuche einen kürzeren oder schmaleren Verbinder oder verschiebe den Schnitt.',
  'engineWarning.SPLIT_JOINT_PARTIAL_GLUE.uncovered': 'An Verbindung {label} ({a}–{b}) haben {glued} von {total} Bereichen der Fläche keinen Verbinder: diese Bereiche werden nur geklebt.',
  'engineWarning.SPLIT_CONNECTOR_DEPTH_REDUCED': 'An Verbindung {label} ({a}–{b}) greift der Verbinder {depth} mm statt {requested} mm tief: tiefer bliebe nicht die Mindestwand nach außen.',
  'engineWarning.SPLIT_JOINT_WEAK': 'Verbindung {label} ({a}–{b}) ist für ihren Querschnitt schwach: die Verbinder ({count}) decken {area} % der Kontaktfläche. Zusätzlich kleben oder den Schnitt in einen breiteren Bereich verschieben.',
};

export const UNIONES_FIRMES_FR = {
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.depth': 'La jonction {label} ({a}–{b}) n’a pas de connecteur : l’une des deux pièces n’est pas assez profonde pour le connecteur et sa paroi.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.near-cuts': 'La jonction {label} ({a}–{b}) n’a pas de connecteur : près des autres coupes, sa section n’a plus de place pour en loger un.',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.no-room': 'La jonction {label} ({a}–{b}) n’a pas de connecteur : aucun endroit de la face n’a été trouvé avec assez de profondeur et de paroi vers l’extérieur et vers les connecteurs voisins. Essaie un connecteur plus court ou plus étroit, ou déplace la coupe.',
  'engineWarning.SPLIT_JOINT_PARTIAL_GLUE.uncovered': 'Dans la jonction {label} ({a}–{b}), {glued} des {total} zones de la face n’ont pas de connecteur : ces zones sont seulement à coller.',
  'engineWarning.SPLIT_CONNECTOR_DEPTH_REDUCED': 'À la jonction {label} ({a}–{b}), le connecteur entre de {depth} mm au lieu de {requested} mm : plus profond, il ne resterait pas la paroi minimale vers l’extérieur.',
  'engineWarning.SPLIT_JOINT_WEAK': 'La jonction {label} ({a}–{b}) est faible pour sa section : les connecteurs ({count}) couvrent {area} % du contact. Collez-la aussi ou déplacez la coupe vers une zone plus large.',
};

export const UNIONES_FIRMES_HI = {
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.depth': 'जोड़ {label} ({a}–{b}) में कनेक्टर नहीं है: दोनों भागों में से एक कनेक्टर और उसकी दीवार के लिए पर्याप्त गहरा नहीं है।',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.near-cuts': 'जोड़ {label} ({a}–{b}) में कनेक्टर नहीं है: दूसरे कटों के पास सेक्शन में कनेक्टर के लिए खाली जगह नहीं बचती।',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.no-room': 'जोड़ {label} ({a}–{b}) में कनेक्टर नहीं है: सतह पर पर्याप्त गहराई और बाहर की ओर तथा पड़ोसी कनेक्टरों तक पर्याप्त दीवार वाली कोई जगह नहीं मिली। छोटा या पतला कनेक्टर आज़माएँ, या कट को खिसकाएँ।',
  'engineWarning.SPLIT_JOINT_PARTIAL_GLUE.uncovered': 'जोड़ {label} ({a}–{b}) में सतह के {total} में से {glued} हिस्सों में कनेक्टर नहीं है: वे हिस्से केवल चिपकाने के लिए हैं।',
  'engineWarning.SPLIT_CONNECTOR_DEPTH_REDUCED': 'जोड़ {label} ({a}–{b}) पर कनेक्टर {requested} मिमी की जगह {depth} मिमी गहरा जाता है: इससे गहरा जाने पर बाहर की ओर न्यूनतम दीवार नहीं बचती।',
  'engineWarning.SPLIT_JOINT_WEAK': 'जोड़ {label} ({a}–{b}) अपने सेक्शन के लिए कमज़ोर है: {count} कनेक्टर संपर्क का {area} % ढकते हैं। इसे चिपकाएँ भी या कट को चौड़े हिस्से पर ले जाएँ।',
};

export const UNIONES_FIRMES_ZH = {
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.depth': '接合 {label}（{a}–{b}）没有连接件：两个零件之一的深度不足以容纳连接件及其壁厚。',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.near-cuts': '接合 {label}（{a}–{b}）没有连接件：靠近其他切口，截面上没有可放置连接件的空间。',
  'engineWarning.SPLIT_JOINT_NO_CONNECTOR.no-room': '接合 {label}（{a}–{b}）没有连接件：接合面上未找到深度足够且对外表面和相邻连接件壁厚足够的位置。请尝试更短或更窄的连接件，或移动切口。',
  'engineWarning.SPLIT_JOINT_PARTIAL_GLUE.uncovered': '接合 {label}（{a}–{b}）的接合面有 {total} 个区域，其中 {glued} 个没有连接件：这些区域只能粘合。',
  'engineWarning.SPLIT_CONNECTOR_DEPTH_REDUCED': '接合 {label}（{a}–{b}）的连接件插入深度为 {depth} 毫米而非 {requested} 毫米：再深就无法向外保留最小壁厚。',
  'engineWarning.SPLIT_JOINT_WEAK': '接合 {label}（{a}–{b}）相对其截面偏弱：{count} 个连接件覆盖接触面的 {area}%。请额外粘合，或将切口移到更宽的位置。',
};
