const SUPABASE_URL = 'https://fzvjhdeodahtxoolxzkx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ6dmpoZGVvZGFodHhvb2x4emt4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxODc5NjYsImV4cCI6MjEwMzc2Mzk2Nn0.CdAgxnvtMwsv1ryyrqpEdmS8ShqQMLALz5ZwHsjSHc';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ==========================================
// 1. Cargar los cursos (solo activos y con cupos disponibles)
// ==========================================
async function cargarCursos() {
    const { data, error } = await supabaseClient
        .from('cursos_publico')
        .select('id, nombre, cupo_total, cupos_disponibles')
        .eq('activo', true)
        .gt('cupos_disponibles', 0)
        .order('nombre', { ascending: true });

    const select = document.getElementById('cursoSelect');

    if (error) {
        console.error('Error cargando cursos:', error);
        select.innerHTML = '<option value="">Error al cargar cursos</option>';
        return;
    }

    if (!data || data.length === 0) {
        select.innerHTML = '<option value="">No hay cursos con cupos disponibles</option>';
        return;
    }

    select.innerHTML = '<option value="">Seleccione un curso...</option>';
    data.forEach(curso => {
        const option = document.createElement('option');
        option.value = curso.id;
        option.textContent = `${curso.nombre} (${curso.cupos_disponibles} cupos)`;
        option.dataset.cupo = curso.cupo_total;
        select.appendChild(option);
    });
}

// ==========================================
// 2. Tarjeta de datos de pago
// ==========================================
let numeroCuentaPlano = '';

function formatearCuenta(v) {
    const limpio = String(v || '').replace(/\s+/g, '');
    return /^\d+$/.test(limpio) ? (limpio.match(/.{1,4}/g) || []).join(' ') : String(v || '');
}

async function cargarDatosPago() {
    const card = document.getElementById('bankCard');
    if (!card) return;

    try {
        const { data, error } = await supabaseClient
            .from('cuenta_banco')
            .select('*')
            .eq('id', 1)
            .maybeSingle();

        if (error || !data || !data.numero_cuenta) return;

        numeroCuentaPlano = String(data.numero_cuenta).replace(/\s+/g, '');
        document.getElementById('bkNumero').textContent = formatearCuenta(data.numero_cuenta);
        document.getElementById('bkAc').textContent = data.nombre_ac || '—';
        document.getElementById('bkBanco').textContent = data.nombre_banco || '—';
        document.getElementById('bkRif').textContent = data.rif || '—';
        card.hidden = false;
    } catch (err) {
        console.error('No se pudieron cargar los datos de pago:', err);
    }
}

document.getElementById('bkCopy')?.addEventListener('click', async () => {
    const txt = document.getElementById('bkCopyTxt');
    try {
        await navigator.clipboard.writeText(numeroCuentaPlano);
    } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = numeroCuentaPlano;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (_) {}
        ta.remove();
    }
    if (txt) {
        txt.textContent = '¡Copiado!';
        setTimeout(() => { txt.textContent = 'Copiar'; }, 1800);
    }
});

// ==========================================
// 3. Lógica de edad y autorización de menores
// ==========================================
function calcularEdad(fecha) {
    if (!fecha) return null;
    const hoy = new Date();
    const nac = new Date(fecha);
    let edad = hoy.getFullYear() - nac.getFullYear();
    const m = hoy.getMonth() - nac.getMonth();
    if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) edad--;
    return edad;
}

function actualizarSeccionMenor() {
    const fecha = document.getElementById('fechaNacimiento')?.value;
    const seccion = document.getElementById('seccionAutorizacionMenor');
    const input = document.getElementById('autorizacionMenor');

    if (!seccion || !input) return;

    const edad = calcularEdad(fecha);

    if (edad !== null && edad < 18) {
        seccion.style.display = 'block';
        input.required = true;
    } else {
        seccion.style.display = 'none';
        input.required = false;
        input.value = '';
    }
}

document.getElementById('fechaNacimiento')?.addEventListener('change', actualizarSeccionMenor);
document.getElementById('fechaNacimiento')?.addEventListener('input', actualizarSeccionMenor);

async function cargarTemplateAutorizacion() {
    try {
        const { data } = await supabaseClient
            .from('configuracion')
            .select('valor')
            .eq('clave', 'autorizacion_menor_template_url')
            .maybeSingle();

        const btn = document.getElementById('btnDescargarAutorizacion');
        const aviso = document.getElementById('avisoTemplate');

        if (!data?.valor) {
            if (btn) {
                btn.href = '#';
                btn.style.opacity = '0.55';
                btn.style.pointerEvents = 'none';
            }
            if (aviso) aviso.style.display = 'inline';
            return;
        }

        if (btn) {
            btn.href = data.valor;
            btn.style.opacity = '1';
            btn.style.pointerEvents = 'auto';
        }
        if (aviso) aviso.style.display = 'none';
    } catch (e) {
        console.error('Error al cargar template de autorización:', e);
    }
}

// ==========================================
// 4. Subir archivo al Storage
// ==========================================
async function subirArchivo(file, carpeta) {
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
    const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const path = `${carpeta}/${fileName}`;

    const { error } = await supabaseClient.storage
        .from('documentos-inscripcion')
        .upload(path, file, { contentType: file.type });

    if (error) throw error;

    const { data } = supabaseClient.storage
        .from('documentos-inscripcion')
        .getPublicUrl(path);

    return data.publicUrl;
}

// ==========================================
// 5. Envío del formulario
// ==========================================
document.getElementById('formInscripcion').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btnEnviar = document.getElementById('btnEnviar');

    // Capturar valores
    const cedula = document.getElementById('identificacion').value.trim();
    const nacionalidad = document.getElementById('nacionalidad').value;
    const nombres = document.getElementById('nombres').value.trim();
    const apellidos = document.getElementById('apellidos').value.trim();
    const telefono = document.getElementById('telefono').value.trim();
    const whatsapp = document.getElementById('whatsapp').value.trim();
    const municipio = document.getElementById('municipio').value.trim();
    const ocupacion = document.getElementById('ocupacion').value.trim();
    const institucion = document.getElementById('institucion').value.trim();

    const soloNumeros = /^[0-9]+$/;
    const soloLetrasYEspacios = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/;

    // Validaciones
    if (!soloNumeros.test(cedula)) {
        alert('La Cédula de Identidad solo debe contener números.');
        document.getElementById('identificacion').focus();
        return;
    }

    if (nacionalidad === 'Venezolana' || nacionalidad === 'V') {
        if (cedula.length < 6 || cedula.length > 8) {
            alert('Para nacionalidad Venezolana, la cédula debe tener entre 6 y 8 dígitos.');
            document.getElementById('identificacion').focus();
            return;
        }
    } else if (nacionalidad === 'Extranjero' || nacionalidad === 'E') {
        if (cedula.length < 7 || cedula.length > 15) {
            alert('Para extranjeros, la cédula o documento debe ser válido (entre 7 y 15 dígitos).');
            document.getElementById('identificacion').focus();
            return;
        }
    }

    if (!soloLetrasYEspacios.test(nombres) || !soloLetrasYEspacios.test(apellidos)) {
        alert('Los Nombres y Apellidos solo deben contener letras.');
        return;
    }

    if (nombres.length > 20 || apellidos.length > 20) {
        alert('Los Nombres y Apellidos no pueden tener más de 20 caracteres cada uno.');
        return;
    }

    if (!soloNumeros.test(telefono) || !soloNumeros.test(whatsapp)) {
        alert('Los campos de Teléfono y WhatsApp solo deben contener números.');
        return;
    }

    if (telefono.length < 10 || telefono.length > 15 || whatsapp.length < 10 || whatsapp.length > 15) {
        alert('El número de teléfono o WhatsApp debe tener una longitud válida (entre 10 y 15 dígitos).');
        return;
    }

    if (!soloLetrasYEspacios.test(municipio) || !soloLetrasYEspacios.test(ocupacion) || !soloLetrasYEspacios.test(institucion)) {
        alert('Los campos de Municipio, Ocupación e Institución no deben contener números ni caracteres especiales.');
        return;
    }

    // Validar autorización si es menor de edad
    const edad = calcularEdad(document.getElementById('fechaNacimiento').value);
    const archivoAutorizacion = document.getElementById('autorizacionMenor')?.files[0];

    if (edad !== null && edad < 18 && !archivoAutorizacion) {
        alert('Debes subir la Autorización de Representantes firmada porque el estudiante es menor de edad.');
        document.getElementById('autorizacionMenor')?.focus();
        return;
    }

    btnEnviar.disabled = true;
    btnEnviar.textContent = 'Procesando inscripción...';

    try {
        const cursoId = document.getElementById('cursoSelect').value;
        const cupoMax = parseInt(document.getElementById('cursoSelect').selectedOptions[0]?.dataset.cupo) || 30;

        // Aviso rápido de cupo (la protección real es el trigger en la base de datos)
        const { count, error: countError } = await supabaseClient
            .from('inscripciones')
            .select('*', { count: 'exact', head: true })
            .eq('curso_id', cursoId);

        if (countError) throw countError;

        if (count >= cupoMax) {
            alert(`Lo sentimos, este curso ya alcanzó el límite máximo de ${cupoMax} personas.`);
            cargarCursos();
            return;
        }

        // Subir archivos
        const carnetFile = document.getElementById('fotoCarnet').files[0];
        const cedulaFile = document.getElementById('fotoCedula').files[0];
        const pagoFile = document.getElementById('comprobantePago').files[0];

        const carnetUrl = await subirArchivo(carnetFile, 'carnets');
        const cedulaUrl = await subirArchivo(cedulaFile, 'cedulas');
        const pagoUrl = await subirArchivo(pagoFile, 'pagos');

        let autorizacionUrl = null;
        if (archivoAutorizacion) {
            autorizacionUrl = await subirArchivo(archivoAutorizacion, 'autorizaciones');
        }

        // Insertar en la base de datos
        const { error: insertError } = await supabaseClient.from('inscripciones').insert([{
            curso_id: cursoId,
            numero_identificacion: cedula,
            nacionalidad: document.getElementById('nacionalidad').value,
            nombres: nombres,
            apellidos: apellidos,
            fecha_nacimiento: document.getElementById('fechaNacimiento').value,
            sexo: document.getElementById('sexo').value,
            telefono: telefono,
            whatsapp: whatsapp,
            correo_electronico: document.getElementById('correo').value,
            direccion: document.getElementById('direccion').value,
            municipio_ciudad: municipio,
            estado: document.getElementById('estado').value,
            ocupacion: ocupacion,
            nivel_educativo: document.getElementById('nivelEducativo').value,
            institucion: institucion,
            foto_carnet_url: carnetUrl,
            foto_cedula_url: cedulaUrl,
            comprobante_pago_url: pagoUrl,
            autorizacion_menor_url: autorizacionUrl
        }]);

        if (insertError) {
            const msg = insertError.message || '';

            if (msg.includes('CUPO_AGOTADO')) {
                alert('Lo sentimos, el curso se llenó mientras enviabas tu inscripción.');
                cargarCursos();
                return;
            }

            if (msg.includes('CURSO_CERRADO')) {
                alert('Este curso ya no está abierto a inscripciones.');
                cargarCursos();
                return;
            }

            throw insertError;
        }

        alert('¡Inscripción realizada con éxito! Sus datos y documentos han sido guardados.');
        document.getElementById('formInscripcion').reset();
        actualizarSeccionMenor();
        cargarCursos();

    } catch (error) {
        console.error('Error en el proceso:', error);
        alert('Hubo un error al procesar la inscripción: ' + error.message);
    } finally {
        btnEnviar.disabled = false;
        btnEnviar.textContent = 'Enviar Inscripción';
    }
});

// ==========================================
// Inicialización
// ==========================================
window.onload = () => {
    cargarCursos();
    cargarDatosPago();
    cargarTemplateAutorizacion();
};