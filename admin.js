/* =========================================================
   CONFIGURACIÓN DE SUPABASE Y CONTROL DE SESIÓN
   ========================================================= */
const SUPABASE_URL = "https://fzvjhdeodahtxoolxzkx.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ6dmpoZGVvZGFodHhvb2x4emt4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxODc5NjYsImV4cCI6MjEwMzc2Mzk2Nn0.CdAgxnvtMwsv1ryyrqpEdmS8ShqQMLALz5_ZwHsjSHc";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TUTORES_BUCKET = 'documentos-inscripcion';

// Control de Acceso por Sesión
(function checkSession() {
  let role = null;
  try { role = sessionStorage.getItem('ceic_role'); } catch (e) {}
  if (role !== 'admin') {
    window.location.href = 'login.html';
  }
})();

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const esPdf = s => /\.pdf(\?|$)/i.test(s || '');

const SEAL_SVG = `
<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
  <circle cx="200" cy="200" r="185" fill="none" stroke="#2B547E" stroke-width="18" />
  <path d="M 140 70 Q 160 70 160 90 L 160 110 Q 160 135 140 145 Q 120 135 120 110 L 120 90 Q 120 70 140 70 Z" fill="#800000" />
  <path d="M 140 70 Q 160 70 160 90 L 160 110 Q 160 135 140 145 Z" fill="#2B547E" />
  <text x="200" y="255" font-family="'Times New Roman', Times, serif" font-weight="bold" font-size="95" fill="#000" text-anchor="middle" letter-spacing="2">CEIC</text>
  <text x="200" y="288" font-family="'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="11.5" fill="#111" text-anchor="middle" letter-spacing="0.5">CENTRO EDUCATIVO INTEGRAL COMUNITARIO</text>
</svg>`;

const sealSlot1 = document.getElementById('sealSlot1');
const sealSlot2 = document.getElementById('sealSlot2');
if (sealSlot1) sealSlot1.innerHTML = SEAL_SVG;
if (sealSlot2) sealSlot2.innerHTML = SEAL_SVG;

try {
  const adminName = sessionStorage.getItem('ceic_username') || 'admin';
  const adminLabel = document.getElementById('adminLabel');
  if (adminLabel) adminLabel.textContent = adminName;
} catch (e) {}

const root = document.documentElement;
document.getElementById('themeToggle')?.addEventListener('click', () => {
  const current = root.getAttribute('data-theme');
  root.setAttribute('data-theme', current === 'dark' ? 'light' : 'dark');
});

document.getElementById('logoutBtn')?.addEventListener('click', () => {
  sessionStorage.removeItem('ceic_role');
  sessionStorage.removeItem('ceic_username');
  window.location.href = 'login.html';
});

/* =========================================================
   NAVEGACIÓN ENTRE VISTAS
   ========================================================= */
function cambiarVista(vista) {
  document.querySelectorAll('.sidebar .course-item').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.vista-panel').forEach(el => el.style.display = 'none');

  const mapa = {
    alumnos:  ['menuAlumnos',  'seccionAlumnos'],
    porCurso: ['menuPorCurso', 'seccionPorCurso'],
    pagos:    ['menuPagos',    'seccionPagos'],
    cursos:   ['menuCursos',   'seccionCursos'],
    horarios: ['menuHorarios', 'seccionHorarios'],
    tutores:  ['menuTutores',  'seccionTutores'],
    fechas:   ['menuFechas',   'seccionFechas'],
    banco:    ['menuBanco',    'seccionBanco'],
    galeria:  ['menuGaleria',  'seccionGaleria']
  };

  if (mapa[vista]) {
    const [menu, seccion] = mapa[vista];
    document.getElementById(menu)?.classList.add('active');
    const secEl = document.getElementById(seccion);
    if (secEl) secEl.style.display = 'block';
  }

  if (vista === 'cursos') cargarCursosAdmin();
  if (vista === 'pagos') cargarPagos();
  if (vista === 'horarios') cargarHorariosAdmin();
  if (vista === 'tutores') cargarTutoresAdmin();
  if (vista === 'fechas') cargarFechasInscripcion();
  if (vista === 'banco') cargarCuentaBanco();
  if (vista === 'galeria') cargarGaleriaAdmin();
}

/* =========================================================
   DATOS GENERALES: CURSOS E INSCRITOS
   ========================================================= */
let cursosGlobal = [];
let alumnosGlobal = [];

const nombreCurso = id => {
  const c = cursosGlobal.find(x => String(x.id) === String(id));
  return c ? `${c.nombre}${c.ciclo ? ' · ' + c.ciclo : ''}` : 'Sin curso';
};

async function inicializarPanel() {
  try {
    const { data: cursos, error: e1 } = await supabaseClient.from('cursos').select('*');
    if (e1) throw e1;
    cursosGlobal = cursos || [];
    llenarSelectHorario();
    llenarSelectTutor();

    const { data: insc, error: e2 } = await supabaseClient.from('inscripciones').select('*');
    if (e2) throw e2;
    alumnosGlobal = insc || [];

    const statsRow = document.getElementById('statsRow');
    if (statsRow) {
      statsRow.innerHTML = `
        <div class="stat"><div class="num">${alumnosGlobal.length}</div><div class="lbl">Total inscritos</div></div>
        <div class="stat"><div class="num">${cursosGlobal.length}</div><div class="lbl">Cursos registrados</div></div>`;
    }

    // Cargar ciclos y filtrar
    await cargarCiclos();
    filtrarInscripcionesPorCiclo();

    const sel = document.getElementById('selectCurso');
    if (sel) {
      const previo = sel.value;
      sel.innerHTML = '<option value="">— Selecciona un curso —</option>' +
        cursosGlobal.map(c => {
          const n = alumnosGlobal.filter(a => String(a.curso_id) === String(c.id)).length;
          return `<option value="${esc(c.id)}">${esc(c.nombre)} · ${esc(c.ciclo || '')} (${n})</option>`;
        }).join('');
      sel.value = previo;
    }
    mostrarAlumnosCurso();
    actualizarBadgePagos();
  } catch (err) {
    console.error('Error al inicializar panel:', err);
  }
}

function renderizarAlumnos(lista, tbodyId, emptyId, mostrarCurso) {
  const tbody = document.getElementById(tbodyId);
  const empty = document.getElementById(emptyId);
  if (!tbody || !empty) return;
  tbody.innerHTML = '';

  if (!lista.length) { empty.style.display = 'block'; return; }
  empty.style.display = 'none';

  lista.forEach(a => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div class="stu-name">${esc(a.nombres)} ${esc(a.apellidos)}</div>
        <div class="stu-sub">${esc(a.nacionalidad || 'V')}</div>
      </td>
      ${mostrarCurso ? `<td><span class="badge">${esc(nombreCurso(a.curso_id))}</span></td>` : ''}
      <td><span class="badge">${esc(a.numero_identificacion)}</span></td>
      <td>${esc(a.telefono || 'N/A')}</td>
      <td>${esc(a.correo_electronico || 'N/A')}</td>
      ${mostrarCurso ? '' : `<td>${esc(a.ocupacion || 'N/A')}</td>`}
      <td>
        <div class="row-actions">
          <button class="ficha-btn" onclick="verFichaPorId('${esc(a.id)}')">Ver Ficha</button>
          ${!mostrarCurso ? `
            <button class="ficha-btn" style="background:var(--primary-blue);" onclick="abrirEditarEstudiante('${esc(a.id)}')">Editar</button>
            <button class="ficha-btn btn-bad" onclick="eliminarEstudiante('${esc(a.id)}', '${esc(a.nombres)} ${esc(a.apellidos)}')">Eliminar</button>
          ` : ''}
        </div>
      </td>`;
    tbody.appendChild(tr);
  });
}

function verFichaPorId(id) {
  const alumno = alumnosGlobal.find(a => String(a.id) === String(id));
  if (alumno) verFicha(alumno);
}

function filtrar(lista, term) {
  term = (term || '').toLowerCase();
  return lista.filter(a =>
    `${a.nombres} ${a.apellidos}`.toLowerCase().includes(term) ||
    String(a.numero_identificacion || '').toLowerCase().includes(term)
  );
}

/* =========================================================
   GESTIÓN DE INSCRIPCIONES POR CICLO
   ========================================================= */
async function cargarCiclos() {
  const selectCiclo = document.getElementById('filtroCiclo');
  if (!selectCiclo) return;

  const ciclosUnicos = [...new Set(
    (cursosGlobal || [])
      .map(c => c.ciclo)
      .filter(Boolean)
  )].sort().reverse();

  selectCiclo.innerHTML = '<option value="">Todos los ciclos</option>';
  
  ciclosUnicos.forEach(ciclo => {
    const option = document.createElement('option');
    option.value = ciclo;
    option.textContent = ciclo;
    selectCiclo.appendChild(option);
  });

  // Seleccionar el ciclo activo por defecto
  const cicloActivo = (cursosGlobal || []).find(c => c.activo === true)?.ciclo;
  if (cicloActivo) {
    selectCiclo.value = cicloActivo;
    await cargarCursosDelCiclo(cicloActivo);
  }
}

async function cargarCursosDelCiclo(ciclo) {
  const selectCurso = document.getElementById('filtroCursoCiclo');
  if (!selectCurso) return;

  selectCurso.innerHTML = '<option value="">Todos los cursos del ciclo</option>';

  if (!ciclo) return;

  const cursosFiltrados = (cursosGlobal || []).filter(c => c.ciclo === ciclo);

  cursosFiltrados.forEach(curso => {
    const option = document.createElement('option');
    option.value = curso.id;
    option.textContent = `${curso.nombre}${curso.activo ? '' : ' (cerrado)'}`;
    selectCurso.appendChild(option);
  });
}

function filtrarInscripcionesPorCiclo() {
  const ciclo = document.getElementById('filtroCiclo')?.value || '';
  const cursoId = document.getElementById('filtroCursoCiclo')?.value || '';
  const term = document.getElementById('searchInput')?.value || '';

  let lista = [...alumnosGlobal];

  // Filtrar por ciclo
  if (ciclo) {
    const idsCursosDelCiclo = (cursosGlobal || [])
      .filter(c => c.ciclo === ciclo)
      .map(c => String(c.id));

    lista = lista.filter(a => idsCursosDelCiclo.includes(String(a.curso_id)));
  }

  // Filtrar por curso específico
  if (cursoId) {
    lista = lista.filter(a => String(a.curso_id) === String(cursoId));
  }

  // Aplicar búsqueda de texto
  lista = filtrar(lista, term);

  renderizarAlumnos(lista, 'studentBody', 'emptyState', true);
}

// Eventos del filtro de ciclo
document.getElementById('filtroCiclo')?.addEventListener('change', async (e) => {
  await cargarCursosDelCiclo(e.target.value);
  filtrarInscripcionesPorCiclo();
});

document.getElementById('filtroCursoCiclo')?.addEventListener('change', filtrarInscripcionesPorCiclo);
document.getElementById('btnAplicarFiltroCiclo')?.addEventListener('click', filtrarInscripcionesPorCiclo);

// La búsqueda también usa el filtro de ciclo
document.getElementById('searchInput')?.addEventListener('input', filtrarInscripcionesPorCiclo);

function mostrarAlumnosCurso() {
  const selectCurso = document.getElementById('selectCurso');
  const searchCurso = document.getElementById('searchCurso');
  if (!selectCurso || !searchCurso) return;

  const cursoId = selectCurso.value;
  const term = searchCurso.value;
  const lista = cursoId ? alumnosGlobal.filter(a => String(a.curso_id) === String(cursoId)) : [];
  renderizarAlumnos(filtrar(lista, term), 'studentBodyCurso', 'emptyStateCurso', false);
}
document.getElementById('selectCurso')?.addEventListener('change', mostrarAlumnosCurso);
document.getElementById('searchCurso')?.addEventListener('input', mostrarAlumnosCurso);

/* =========================================================
   FICHA PERSONAL DE ESTUDIANTE
   ========================================================= */
const fichaOverlay = document.getElementById('fichaOverlay');

function verFicha(alumno) {
  const fotoSlot = document.getElementById('fichaFotoSlot');
  const urlFoto = alumno.foto_url || alumno.foto_carnet_url || alumno.foto;

  if (fotoSlot) {
    if (urlFoto) {
      fotoSlot.innerHTML = `<img src="${esc(urlFoto)}" alt="Foto" onerror="this.parentNode.innerHTML='<span class=&quot;no-foto&quot;>Sin foto</span>'">`;
    } else {
      fotoSlot.innerHTML = `<span class="no-foto"><br>Sin foto</span>`;
    }
  }

  const fields = document.getElementById('fichaFields');
  if (fields) {
    fields.innerHTML = `
      <div class="ficha-field"><span class="k">Curso:</span><span class="v">${esc(nombreCurso(alumno.curso_id))}</span></div>
      <div class="ficha-field"><span class="k">Nombres y Apellidos:</span><span class="v">${esc(alumno.nombres)} ${esc(alumno.apellidos)}</span></div>
      <div class="ficha-field"><span class="k">Cédula / Identificación:</span><span class="v">${esc(alumno.nacionalidad || 'V')} ${esc(alumno.numero_identificacion)}</span></div>
      <div class="ficha-field"><span class="k">Fecha de Nacimiento:</span><span class="v">${esc(alumno.fecha_nacimiento || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Sexo:</span><span class="v">${esc(alumno.sexo || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Teléfono / WhatsApp:</span><span class="v">${esc(alumno.telefono || 'N/A')} / ${esc(alumno.whatsapp || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Correo Electrónico:</span><span class="v">${esc(alumno.correo_electronico || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Ubicación:</span><span class="v">${esc(alumno.municipio_ciudad || '')}, ${esc(alumno.estado || '')}</span></div>
      <div class="ficha-field"><span class="k">Dirección:</span><span class="v">${esc(alumno.direccion || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Ocupación:</span><span class="v">${esc(alumno.ocupacion || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Nivel Educativo:</span><span class="v">${esc(alumno.nivel_educativo || 'N/A')}</span></div>
      <div class="ficha-field"><span class="k">Institución / Empresa:</span><span class="v">${esc(alumno.institucion || 'N/A')}</span></div>
    `;
  }

  fichaOverlay?.classList.add('show');
}

document.getElementById('fichaClose')?.addEventListener('click', () => fichaOverlay?.classList.remove('show'));
document.getElementById('fichaCancelBtn')?.addEventListener('click', () => fichaOverlay?.classList.remove('show'));
document.getElementById('fichaPrintBtn')?.addEventListener('click', () => window.print());

/* =========================================================
   EDICIÓN Y ELIMINACIÓN DE ESTUDIANTES
   ========================================================= */
const modalEditarEstudianteOverlay = document.getElementById('modalEditarEstudianteOverlay');

function abrirEditarEstudiante(id) {
  const alumno = alumnosGlobal.find(a => String(a.id) === String(id));
  if (!alumno) return;

  document.getElementById('editEstudianteId').value = alumno.id;
  document.getElementById('editNombre').value = alumno.nombres || '';
  document.getElementById('editApellido').value = alumno.apellidos || '';
  document.getElementById('editNacionalidad').value = alumno.nacionalidad || '';
  document.getElementById('editCedula').value = alumno.numero_identificacion || '';
  document.getElementById('editFechaNacimiento').value = alumno.fecha_nacimiento || '';
  document.getElementById('editSexo').value = alumno.sexo || 'Masculino';
  document.getElementById('editTelefono').value = alumno.telefono || '';
  document.getElementById('editWhatsapp').value = alumno.whatsapp || '';
  document.getElementById('editCorreo').value = alumno.correo_electronico || '';
  document.getElementById('editEstado').value = alumno.estado || '';
  document.getElementById('editMunicipio').value = alumno.municipio_ciudad || '';
  document.getElementById('editDireccion').value = alumno.direccion || '';
  document.getElementById('editOcupacion').value = alumno.ocupacion || '';
  document.getElementById('editNivelEducativo').value = alumno.nivel_educativo || '';
  document.getElementById('editInstitucion').value = alumno.institucion || '';

  const selectEditCurso = document.getElementById('editCursoSelect');
  if (selectEditCurso) {
    selectEditCurso.innerHTML = cursosGlobal.map(c => 
      `<option value="${esc(c.id)}" ${String(c.id) === String(alumno.curso_id) ? 'selected' : ''}>${esc(c.nombre)} · ${esc(c.ciclo || '')}</option>`
    ).join('');
  }

  modalEditarEstudianteOverlay?.classList.add('show');
}

document.getElementById('modalEditarEstudianteClose')?.addEventListener('click', () => {
  modalEditarEstudianteOverlay?.classList.remove('show');
});
document.getElementById('modalEditarEstudianteCancel')?.addEventListener('click', () => {
  modalEditarEstudianteOverlay?.classList.remove('show');
});

document.getElementById('formEditarEstudiante')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editEstudianteId').value;

  const datosActualizados = {
    nombres: document.getElementById('editNombre').value.trim(),
    apellidos: document.getElementById('editApellido').value.trim(),
    nacionalidad: document.getElementById('editNacionalidad').value.trim(),
    numero_identificacion: document.getElementById('editCedula').value.trim(),
    fecha_nacimiento: document.getElementById('editFechaNacimiento').value || null,
    sexo: document.getElementById('editSexo').value,
    telefono: document.getElementById('editTelefono').value.trim(),
    whatsapp: document.getElementById('editWhatsapp').value.trim(),
    correo_electronico: document.getElementById('editCorreo').value.trim(),
    estado: document.getElementById('editEstado').value.trim(),
    municipio_ciudad: document.getElementById('editMunicipio').value.trim(),
    direccion: document.getElementById('editDireccion').value.trim(),
    ocupacion: document.getElementById('editOcupacion').value.trim(),
    nivel_educativo: document.getElementById('editNivelEducativo').value.trim(),
    institucion: document.getElementById('editInstitucion').value.trim(),
    curso_id: document.getElementById('editCursoSelect').value
  };

  const { error } = await supabaseClient
    .from('inscripciones')
    .update(datosActualizados)
    .eq('id', id);

  if (error) {
    alert('Error al actualizar el estudiante: ' + error.message);
    return;
  }

  alert('Estudiante actualizado con éxito');
  modalEditarEstudianteOverlay?.classList.remove('show');
  await inicializarPanel();
});

async function eliminarEstudiante(id, nombreCompleto) {
  if (!confirm(`¿Estás seguro de eliminar permanentemente a "${nombreCompleto}" del registro de inscritos?`)) return;

  const { error } = await supabaseClient
    .from('inscripciones')
    .delete()
    .eq('id', id);

  if (error) {
    alert('Error al eliminar el registro: ' + error.message);
    return;
  }

  alert('Estudiante eliminado correctamente.');
  await inicializarPanel();
}

/* =========================================================
   EL RESTO DE FUNCIONES (cursos, horarios, tutores, pagos, etc.)
   se mantienen exactamente igual que en tu archivo original.
   Solo se agregó la parte de