/**
 * Modelos de dominio para la generación de exámenes vía RabbitMQ / backend Typst.
 * Contrato: queue solicitud  evaluaciones.generacion.typst
 *           queue resultado evaluaciones.generacion.resultado
 */

export interface GeneracionTypstVariante {
  letra: string;
  semilla: number;
  totalPreguntas?: number;
  archivoPdfPath: string;
  archivoTypstPath: string;
  archivoRemarkXlsxPath?: string;
}

export interface GeneracionTypstMapeo {
  codigoEstudiante: string;
  nombres?: string;
  apellidoPaterno?: string;
  apellidoMaterno?: string;
  letraVariante: string;
  hashControl: string;
  cuadernilloPdfPath: string;
}

export interface ConfiguracionGeneracion {
  rolExamenId: string;
  variantes: GeneracionTypstVariante[];
  mapeos: GeneracionTypstMapeo[];
}

export interface GeneracionTypstRequest {
  jobId: string;
  rolExamenId: string;
  bancoPreguntasId: string;
  seaGroupId?: string;
  variantes: string[];
  ratioEstudiantesPorVariante?: number;
  soloVirtual?: boolean;
  outputBasePath?: string;
  codigosEstudiantes?: string[];
}

export interface GeneracionTypstResultado {
  jobId: string;
  rolExamenId: string;
  estado: string;
  mensaje: string;
  modoPrevisualizacion?: boolean;
  variantes: GeneracionTypstVariante[];
  mapeos: GeneracionTypstMapeo[];
}

export interface PrevisualizacionTypstRequest {
  jobId?: string;
  rolExamenId: string;
  preguntas: Array<Record<string, unknown>>;
  modoVerificacion?: boolean;
  incluirClave?: boolean;
}

export interface GeneracionColaItem {
  jobId: string;
  rolExamenId: string;
  estado: string;
  mensaje: string;
  variantesSolicitadas: number;
  variantesGeneradas: number;
}

export interface GeneracionColaResponse {
  cola: string;
  mensajesPendientes: number;
  tareas: GeneracionColaItem[];
}

export interface DocumentoExamen {
  rolExamenId: string;
  variante: string;
  archivoPdfPath: string;
  nombreArchivo: string;
  estudiantes?: string[];
}

export interface GeneracionHistorialItem {
  jobId: string;
  rolExamenId: string;
  estado: string;
  mensaje?: string;
  solicitadoEn: string;
  actualizadoEn: string;
  totalEstudiantes: number;
  totalVariantes: number;
  esVersionActiva: boolean;
  mapeos: GeneracionTypstMapeo[];
  variantes: GeneracionTypstVariante[];
}

export interface RestaurarGeneracionResponse {
  rolExamenId: string;
  jobIdRestaurado: string;
  totalMapeosRestaurados: number;
  totalCalificacionesRecalibradas: number;
  mensaje: string;
}
