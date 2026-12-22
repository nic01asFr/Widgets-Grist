/* Document d'exemple : un suivi de projet fictif et les widgets TaskFlow Kanban, Gantt et
   Tableau de bord, leur code rangé dans le document. .grist d'environ 1,2 Mo, embarqué en base64. */
const FIXTURE_B64 = "@@exemple@@";

/* Ou tourne la page. Servie par l'Atelier comme artefact, elle est dans un
   bac a sable : origine opaque ("null") alors qu'elle vient de http(s).
   Ouverte en local (file://), l'origine est aussi "null" : c'est le
   protocole qui les distingue. Dans le bac a sable : pas de reseau, pas de
   stockage navigateur, pas de cadre externe, et pas de telechargement tant
   que la CSP de l'Atelier ne porte pas allow-downloads. */
const EN_ARTEFACT = location.protocol !== 'file:' && self.origin === 'null';

let SQL = null, db = null;
let colByRef = {};
let tableIdById = {};
let currentSections = []; // sections de la page courante (multi-sections + linking)
let vueCourante = null;     // id de la page affichee, null en mode Donnees
let ongletDonnees = null;   // onglet du mode Donnees affiche, null sur une page

function setStatus(msg, isErr){
  const el=document.getElementById('status'); el.textContent=msg||''; el.className=isErr?'err':'';
  try{ if(msg && document.getElementById('app').classList.contains('active')) afficherToast(msg, !!isErr); }catch(_){}
}
let _toastT = null;
function afficherToast(msg, err){
  let b = document.getElementById('lecteurToast');
  if(!b){ b = document.createElement('div'); b.id = 'lecteurToast';
    b.setAttribute('role', 'status');
    document.body.appendChild(b); }
  b.className = err ? 'erreur' : 'ok'; b.textContent = (err ? 'Erreur : ' : '') + msg; b.style.opacity = '1';
  clearTimeout(_toastT); _toastT = setTimeout(() => { b.style.opacity = '0'; }, err ? 7000 : 3500);
}
function montrerAvis(texte){
  document.getElementById('avisTexte').textContent = texte;
  document.getElementById('avis').classList.add('visible');
}
document.getElementById('avisFermer').addEventListener('click', () => document.getElementById('avis').classList.remove('visible'));

/* Le document ouvert ne vit qu'en memoire (aucun stockage navigateur) : il
   n'en sort que par un telechargement. Dans le bac a sable de l'Atelier, le
   navigateur refuse ce telechargement sans rien dire a la page tant que la
   CSP ne porte pas allow-downloads : on le tente quand meme (il marchera le
   jour ou l'Atelier l'autorise) et on previent. */
function telecharger(blob, nom){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  if(EN_ARTEFACT){
    montrerAvis(`Si « ${nom} » ne s'est pas téléchargé : l'Atelier sert cette page dans un bac à sable qui bloque encore les téléchargements. Ouvrez index.html en local pour enregistrer vos modifications ; ici, elles restent en mémoire jusqu'à la fermeture de l'onglet.`);
  }
}
function b64ToUint8(b64){ const bin=atob(b64); const arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i); return arr; }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* Moteur SQLite : sql.js en asm.js (pur JavaScript), embarque plus haut
   entre les marqueurs sqljs:debut / sqljs:fin. Pas de WebAssembly : la CSP
   des artefacts de l'Atelier le refuse ('wasm-unsafe-eval' absent). */
async function ensureSql(){
  if(SQL) return SQL;
  setStatus('Chargement du moteur SQLite (embarqué, sans réseau)…');
  SQL = await initSqlJs();
  return SQL;
}
/* Certaines cellules numeriques sont stockees en SQLite non pas comme un
   INTEGER/REAL natif mais comme un blob marshalle Python (format interne
   Grist) : sql.js les renvoie alors en Uint8Array plutot qu'en nombre.
   Trouve en diagnostiquant un vrai widget (Whiteboard) dont les positions
   X/Y arrivaient a 0 sans erreur visible — confirme octet par octet avant
   d'ecrire ce decodeur, pas suppose. Formats CPython marshal geres :
     'i' (105) : int32 signe LE sur 4 octets suivants
     'g' (103) : float64 LE sur 8 octets suivants (frequent aussi)
   Aussi, trouves dans des documents reels (« Modele gestion du
   patrimoine ») : 'u' (texte UTF-8, une valeur hors type dans une colonne
   Numeric), et au besoin N/T/F, 'l' (entier long), 'I', 'f', 's', listes,
   tuples, dictionnaires (marshal version 2, celle de Grist). Un blob qui ne
   se lit pas jusqu'au bout est laisse tel quel plutot que d'inventer une
   valeur. */
function lireMarshal(o){
  const dv = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let i = 0;
  const u32 = () => { const v = dv.getInt32(i, true); i += 4; return v; };
  const texte = n => { const t = new TextDecoder().decode(o.subarray(i, i + n)); i += n; return t; };
  function valeur(){
    const code = String.fromCharCode(o[i++] & 0x7f);
    switch(code){
      case 'N': return null;
      case 'T': return true;
      case 'F': return false;
      case 'i': return u32();
      case 'I': { const v = Number(dv.getBigInt64(i, true)); i += 8; return v; }
      case 'g': { const v = dv.getFloat64(i, true); i += 8; return v; }
      case 'f': { const n = o[i++]; return Number(texte(n)); }
      case 'l': { const n = u32(); let v = 0; for(let k = 0; k < Math.abs(n); k++){ v += dv.getUint16(i, true) * Math.pow(2, 15 * k); i += 2; } return n < 0 ? -v : v; }
      case 'u': case 's': case 't': return texte(u32());
      case 'z': case 'Z': return texte(o[i++]);
      case 'a': case 'A': return texte(u32());
      case '[': case '(': case '<': case '>': { const n = u32(); const l = []; for(let k = 0; k < n; k++) l.push(valeur()); return l; }
      case ')': { const n = o[i++]; const l = []; for(let k = 0; k < n; k++) l.push(valeur()); return l; }
      case '{': { const d = {}; for(;;){ if(o[i] === 48){ i++; return d; } const k = valeur(); d[k] = valeur(); } }
      default: throw new Error('code marshal inconnu ' + code);
    }
  }
  const v = valeur();
  if(i !== o.length) throw new Error('blob marshal non lu en entier');
  return v;
}
function decodeCell(raw){
  if(!(raw instanceof Uint8Array)) return raw;
  try{ return lireMarshal(raw); }catch(e){ return raw; }
}
/* =========================================================================
