export interface EstudianteSincronizadoDetalle {
  codigoEstudiante: string;
  studentOldCode?: number;
  nombreCompleto: string;
  score: number;
  scoreBase?: number | null;
  puntosBonificacionPonderados?: number | null;
  bonificacionSobre100?: number | null;
  motivosBonificacion?: string | null;
  completado?: boolean | null;
  observacion?: string;
  esReprogramado?: boolean;
  sincronizadoSea?: boolean;
  fechaSincronizacionSea?: string;
  sincronizadoSeaPor?: string;
}

export interface SincronizacionNotasSeaReporte {
  rolExamenId: string;
  materiaCodigo: string;
  materiaNombre: string;
  grupo: string;
  modalidad: string;
  tipoParcial: string;
  syllabusCourseId?: string;
  groupId?: string;
  totalEstudiantes: number;
  totalExitosos: number;
  totalFallidos: number;
  fechaSincronizacion?: string;
  sincronizadoPor?: string;
  estudiantes: EstudianteSincronizadoDetalle[];
}

export interface GrupoSincronizacionResumen {
  rolExamenId: string;
  materiaCodigo: string;
  materiaNombre: string;
  semestre?: number;
  grupo: string;
  tipoClase: string;
  esTeorico: boolean;
  modalidad: string;
  tipoParcial: string;
  docenteNombre?: string;
  docenteCi?: string;
  aula?: string;
  campus?: string;
  estadoFlujo: string;
  totalEstudiantes: number;
  totalCalificados: number;
  sincronizadoSea: boolean;
  fechaSincronizacionSea?: string;
  sincronizadoPor?: string;
  sincronizacionSeaResultado?: string;
  esSincronizable: boolean;
  motivoNoSincronizable?: string;
  estudiantesConBonificacionCount?: number;
}

export interface SincronizacionMasivaRequest {
  rolExamenIds: string[];
}

export interface SincronizacionMasivaReporte {
  totalGruposSolicitados: number;
  totalGruposExitosos: number;
  totalGruposFallidos: number;
  totalEstudiantesSincronizados: number;
  fechaEjecucion: string;
  ejecutadoPor: string;
  resultadosPorGrupo: SincronizacionNotasSeaReporte[];
}

export interface DiscrepanciaGrupoItem {
  codigoEstudiante: string;
  studentOldCode?: number;
  nombreEstudiante: string;
  materiaCodigo: string;
  materiaNombre: string;
  sedeCodigo: string;
  carreraCodigo: string;
  tipoParcial: string;
  rolExamenOrigenId: string;
  grupoOrigen: string;
  seaGroupIdOrigen?: string;
  rolExamenDestinoId?: string;
  grupoDestino?: string;
  seaGroupIdDestino?: string;
  notaSobre60?: number;
  notaSobre100?: number;
  esReprogramado?: boolean;
  modalidad?: string;
  estadoDiscrepancia: 'LISTO_PARA_TRASLADAR' | 'CONFLICTO_TIENE_NOTA_EN_DESTINO' | 'NO_ENCONTRADO_EN_SEA' | string;
  detalle?: string;
  notaExistenteDestino100?: number;
}

export interface DiscrepanciaGrupoReporte {
  totalGruposAnalizados: number;
  totalEstudiantesAnalizados: number;
  totalConDiscrepancia: number;
  totalListosParaTrasladar: number;
  totalConflictos: number;
  totalNoEncontradosEnSea: number;
  fechaAnalisis: string;
  analizadoPor: string;
  discrepancias: DiscrepanciaGrupoItem[];
}

export interface DetectarDiscrepanciasRequest {
  rolExamenIds: string[];
  sedeCodigo?: string;
  carreraCodigo?: string;
}

export interface TrasladoCalificacionItemRequest {
  codigoEstudiante: string;
  rolExamenOrigenId: string;
  rolExamenDestinoId: string;
  sobrescribirSiExiste?: boolean;
}

export interface TrasladoCalificacionesRequest {
  traslados: TrasladoCalificacionItemRequest[];
}

export interface TrasladoCalificacionItemResultado {
  codigoEstudiante: string;
  nombreEstudiante?: string;
  rolExamenOrigenId: string;
  grupoOrigen?: string;
  rolExamenDestinoId: string;
  grupoDestino?: string;
  exitoso: boolean;
  mensaje: string;
}

export interface TrasladoCalificacionesResultado {
  totalSolicitados: number;
  totalExitosos: number;
  totalFallidos: number;
  fechaEjecucion: string;
  ejecutadoPor: string;
  resultados: TrasladoCalificacionItemResultado[];
}

export interface ConsolidacionPracticoOrigen {
  rolPracticoId: string;
  grupo: string;
  seaGroupId: string;
  modalidad: string;
  totalInscritos: number;
  totalCalificados: number;
  coincidenConTeorico: number;
}

export interface ConsolidacionEstudianteDetalle {
  codigoEstudiante: string;
  nombreCompleto: string;
  estadoCruce: 'CUBIERTO' | 'FALTANTE' | 'SOBRANTE';
  notaSobre60?: number;
  notaSobre100?: number;
  esReprogramado?: boolean;
  rolOrigenId?: string;
  grupoOrigen?: string;
  rolDestinoSugeridoId?: string;
  grupoDestinoSugerido?: string;
  tieneNotaDisponible: boolean;
  detalle: string;
}

export interface ConsolidacionTeoricoItem {
  rolTeoricoId: string;
  sedeCodigo: string;
  carreraCodigo: string;
  carreraNombre: string;
  materiaCodigo: string;
  materiaNombre: string;
  grupoTeorico: string;
  tipoParcial: string;
  estadoFlujoTeorico: string;
  modalidadTeorico: string;
  totalInscritosTeorico: number;
  totalNotasYaEnTeorico: number;
  casoConsolidacion: 'EXACTO_1_A_1' | 'N_A_1_COMPLETO' | 'CON_FALTANTES_O_SOBRANTES';
  totalCubiertos: number;
  totalFaltantes: number;
  totalSobrantes: number;
  practicosOrigen: ConsolidacionPracticoOrigen[];
  detallesEstudiantes: ConsolidacionEstudianteDetalle[];
}

export interface ConsolidacionPracticosReporte {
  sedeCodigo: string;
  carreraCodigo?: string;
  tipoParcial: string;
  totalTeoricosAnalizados: number;
  totalExactos1a1: number;
  totalNa1Completos: number;
  totalConDiscrepancias: number;
  items: ConsolidacionTeoricoItem[];
}

export interface MigrarPracticosATeoricoRequest {
  rolTeoricoId: string;
  rolPracticoIds: string[];
  sobrescribirExistentes?: boolean;
  codigosEstudiantesPermitidos?: string[];
}

export interface MigrarPracticosATeoricoResultado {
  rolTeoricoId: string;
  grupoTeorico: string;
  migrados: number;
  omitidos: number;
  errores: string[];
  detalles: string[];
}

export interface BonificacionEstudianteInput {
  materiaCodigo: string;
  grupo: string;
  codigoEstudiante: string;
  nombreEstudiante?: string;
  observacion?: string;
}

export interface ImportarBonificacionesRequest {
  sedeCodigo: string;
  carreraCodigo: string;
  tipoParcial: string;
  motivo: string;
  puntosPonderados: number;
  porcentajePonderacionExamen: number;
  nombreArchivo?: string;
  estudiantes: BonificacionEstudianteInput[];
}

export interface LoteBonificacion {
  id: number;
  sedeCodigo: string;
  carreraCodigo: string;
  tipoParcial: string;
  motivo: string;
  puntosPonderados: number;
  porcentajePonderacionExamen: number;
  equivalenciaSobre100: number;
  nombreArchivo?: string;
  totalEstudiantes: number;
  duplicadosOmitidos?: number;
  activo: boolean;
  creadoPor: string;
  creadoEn: string;
  anuladoPor?: string;
  anuladoEn?: string;
}

export interface BonificacionEstudianteDetalle {
  id: number;
  codigoEstudiante: string;
  nombreEstudiante?: string;
  materiaCodigo: string;
  grupo: string;
  observacion?: string;
}

