import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

export interface RolExamenResponse {
  id: string;
  seaGroupId: string;
  seaSyllabusCourseId: string;
  sedeCodigo: string;
  sedeNombre: string;
  carreraCodigo: string;
  carreraNombre: string;
  materiaCodigo: string;
  materiaNombre: string;
  semestre: number;
  grupo: string;
  tipoClase: string;
  docenteNombre: string;
  docenteCi: string;
  tipoParcial: string;
  version: number;
  modalidad: 'PRESENCIAL_CARTILLA' | 'PRESENCIAL_SIN_CARTILLA' | 'VIRTUAL';
  estadoFlujo: 'PROGRAMADO' | 'VALIDADO' | 'GENERADO' | 'IMPRESO' | 'ENTREGADO' | 'DEVUELTO' | 'PENDIENTE_NOTAS' | 'CALIFICADO' | 'CONFIRMADO' | 'SUSPENDIDO';
  semana: number;
  dia: string;
  fecha: string;
  fechaDisplay: string;
  horario: string;
  aula: string;
  campus: string;
  estudiantesInscritosCount: number;
  variantesGeneradasCount: number;
  bancoPreguntasCargado: boolean;
  requiereVerificacion?: boolean;
  estadoVerificacion?: 'PENDIENTE' | 'VERIFICADO' | 'DEVUELTO' | null;
  origenBancoSegundaInstancia?: 'FINAL_HEREDADO' | 'NUEVO' | null;
  puedeAutoHeredarFinal?: boolean;
  cantidadDevoluciones?: number;
  verificadoPor?: string;
  fechaVerificacion?: string;
  hashEncriptacion?: string;
  fechaValidacion?: string;
  fechaGeneracion?: string;
  creadoEn?: string;
  actualizadoEn?: string;
  sincronizadoSea?: boolean;
  fechaSincronizacionSea?: string;
  sincronizadoSeaPor?: string;
  sincronizacionSeaResultado?: string;
  fueRestablecido?: boolean;
  estadoPrevioRestablecimiento?: string;
  motivoRestablecimiento?: string;
  fechaRestablecimiento?: string;
  snapshotEntregaEstudiantesJson?: string;
  conciliacionDevolucionJson?: string;
  cantidadRezagados?: number;
  tieneRezagados?: boolean;
  cantidadReprogramadosAgendados?: number;
  proximaFechaReprogramada?: string;
  proximoHorarioReprogramado?: string;
  reprogramacionesAgendadas?: ReprogramacionProgramada[];
}

export interface EstudianteProgramadoItem {
  id?: number;
  codigoEstudiante: string;
  nombreCompleto?: string;
  motivo?: string;
  estadoIndividual: 'PROGRAMADO' | 'GENERADO' | 'CALIFICADO' | 'CANCELADO' | string;
}

export interface ReprogramacionProgramada {
  id: number;
  rolExamenId: string;
  fechaReprogramada: string;
  horario: string;
  aula?: string;
  observacion?: string;
  estado: 'PROGRAMADO' | 'GENERADO' | 'CALIFICADO' | 'CANCELADO' | string;
  programadoPor: string;
  jobGeneracionId?: string;
  creadoEn?: string;
  actualizadoEn?: string;
  estudiantes: EstudianteProgramadoItem[];
}

export interface ReprogramacionProgramadaRequest {
  fechaReprogramada: string;
  horario: string;
  aula?: string;
  observacion?: string;
  estudiantes: {
    codigoEstudiante: string;
    nombreCompleto?: string;
    motivo?: string;
  }[];
}

export interface EstudianteReprogramable {
  codigoEstudiante: string;
  nombreCompleto: string;
  letraVariante?: string | null;
  estadoExamen: string;
  notaSobre100?: number | null;
  yaAgendado: boolean;
  yaRezagado: boolean;
}

export interface EstudianteRezagadoDto {
  codigoEstudiante: string;
  nombreCompleto: string;
  origen: 'ESCRITO_REZAGADO' | 'ORAL_REPROGRAMADO' | 'AGENDADO_DIRECCION' | string;
  letraVariante?: string | null;
  fechaGeneracionRezagado?: string | null;
  generadoPor?: string | null;
  fechaExamenReprogramado?: string | null;
  motivoReprogramacion?: string | null;
  notaSobre60?: number | null;
  notaSobre100?: number | null;
  estadoCalificacion?: string | null;
  sincronizadoSea?: boolean;
  cuadernilloPdfPath?: string | null;
  fechaProgramada?: string | null;
  horarioProgramado?: string | null;
  estadoAgenda?: string | null;
}

export interface RolExamenCreateRequest {
  id: string;
  seaGroupId: string;
  seaSyllabusCourseId: string;
  sedeCodigo: string;
  sedeNombre: string;
  carreraCodigo: string;
  carreraNombre: string;
  materiaCodigo: string;
  materiaNombre: string;
  semestre: number;
  grupo: string;
  tipoClase: string;
  tipoParcial: string;
  version?: number;
  modalidad: 'PRESENCIAL_CARTILLA' | 'PRESENCIAL_SIN_CARTILLA' | 'VIRTUAL';
  semana: number;
  dia: string;
  fecha: string;
  fechaDisplay: string;
  horario: string;
  aula: string;
  campus: string;
  /** Solo se activa para la importación masiva desde Excel. */
  importacion?: boolean;
}

export interface RolExamenEstadoRequest {
  nuevoEstado: RolExamenResponse['estadoFlujo'];
  motivo?: string;
  usuario?: string;
  ipOrigen?: string;
  snapshotEntregaEstudiantesJson?: string;
  conciliacionDevolucionJson?: string;
  cantidadRezagados?: number;
  tieneRezagados?: boolean;
}

export interface EstudianteRegularizado {
  studentCode: string;
  fullName: string;
  cuotasPrevias: number;
  cuotasActuales: number;
}

export interface EstudianteEntregaDetalle {
  studentCode: string;
  fullName: string;
  paidInstallments: number;
  totalInstallments: number;
  habilitado: boolean;
  regularizado: boolean;
}

export interface ConciliacionEntregaResponse {
  hayCambios: boolean;
  cuotaRequerida: number;
  totalEstudiantes: number;
  totalHabilitadosInicial: number;
  totalHabilitadosActual: number;
  estudiantesRegularizados: EstudianteRegularizado[];
  estudiantesActuales: EstudianteEntregaDetalle[];
}

export interface CambiarModalidadRequest {
  modalidad: RolExamenResponse['modalidad'];
}

export interface RestablecerRolRequest {
  motivo: string;
  usuario?: string;
  ipOrigen?: string;
}

export interface AuditoriaRolExamen {
  id: number;
  rolExamenId: string;
  etapaOrigen: string;
  etapaDestino: string;
  accion: string;
  usuario: string;
  ipOrigen?: string;
  detallesJson?: string;
  fechaEvento?: string;
}

export interface ReprogramarRangoRequest {
  sedeCodigo: string;
  carreraCodigo: string;
  fechaDesdeOrigen: string;
  fechaHastaOrigen: string;
  fechaNuevaInicio: string;
  motivo?: string;
}

export interface ReprogramarRangoResponse {
  totalReprogramados: number;
  mensaje: string;
  examenesActualizados: RolExamenResponse[];
}

export interface MateriaCuotaEstudiante {
  rolExamenId: string;
  materiaCodigo: string;
  materiaNombre: string;
  grupo: string;
  docenteNombre?: string;
  tipoParcial: string;
  cuotaRequerida: number;
  habilitado: boolean;
  estadoFlujo: string;
}

export interface ConsultaCuotasEstudianteResponse {
  codigoEstudiante: string;
  nombreCompleto: string;
  carrera: string;
  sede: string;
  cuotasCanceladas: number;
  totalCuotas: number;
  descripcionCuotas: string;
  habilitadoPrimerParcial: boolean;
  habilitadoSegundoParcial: boolean;
  habilitadoExamenFinal: boolean;
  tieneAutorizacionFinanciera?: boolean;
  autorizacionMotivo?: string;
  autorizacionVigencia?: string;
  cuotaRequerida1P: number;
  cuotaRequerida2P: number;
  cuotaRequeridaFinal: number;
  origenDatos: string;
  fechaConsulta: string;
  materias: MateriaCuotaEstudiante[];
}

/**
 * Servicio frontend para gestionar Roles de Examen desde el backend.
 */
@Injectable({
  providedIn: 'root'
})
export class RolExamenService {
  private readonly _http = inject(HttpClient);
  private readonly _baseUrl = '/api/roles-examen';

  /**
   * Lista los roles de examen filtrando opcionalmente por sede y/o carrera.
   */
  public listar(sedeCodigo?: string, carreraCodigo?: string, campus?: string): Observable<RolExamenResponse[]> {
    let params = new HttpParams();
    if (sedeCodigo) {
      params = params.set('sedeCodigo', sedeCodigo);
    }
    if (carreraCodigo) {
      params = params.set('carreraCodigo', carreraCodigo);
    }
    if (campus) {
      params = params.set('campus', campus);
    }

    return this._http.get<RolExamenResponse[]>(this._baseUrl, { params }).pipe(
      catchError(err => {
        console.error('[RolExamenService] Error al listar roles de examen:', err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Obtiene un rol de examen por su ID.
   */
  public obtenerPorId(id: string): Observable<RolExamenResponse> {
    return this._http.get<RolExamenResponse>(`${this._baseUrl}/${id}`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al obtener rol de examen ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Crea un nuevo rol de examen.
   */
  public crear(dto: RolExamenCreateRequest): Observable<RolExamenResponse> {
    return this._http.post<RolExamenResponse>(this._baseUrl, dto).pipe(
      catchError(err => {
        console.error('[RolExamenService] Error al crear rol de examen:', err);
        return throwError(() => err);
      })
    );
  }

  public actualizar(id: string, dto: RolExamenCreateRequest): Observable<RolExamenResponse> {
    return this._http.put<RolExamenResponse>(`${this._baseUrl}/${id}`, dto).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al actualizar rol de examen ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public cambiarModalidad(id: string, modalidad: RolExamenResponse['modalidad']): Observable<RolExamenResponse> {
    return this._http.put<RolExamenResponse>(`${this._baseUrl}/${id}/modalidad`, { modalidad }).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al cambiar la modalidad del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public eliminar(id: string): Observable<void> {
    return this._http.delete<void>(`${this._baseUrl}/${id}`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al eliminar rol de examen ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  /** Elimina en una sola operación los roles PROGRAMADOS seleccionados. */
  public vaciar(ids: string[]): Observable<void> {
    return this._http.delete<void>(`${this._baseUrl}/vaciar`, { body: ids }).pipe(
      catchError(err => {
        console.error('[RolExamenService] Error al vaciar los roles de examen:', err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Transiciona el estado de un rol de examen.
   */
  public transicionarEstado(id: string, dto: RolExamenEstadoRequest): Observable<RolExamenResponse> {
    return this._http.post<RolExamenResponse>(`${this._baseUrl}/${id}/transicion`, dto).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al transicionar estado del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public restablecerAValidado(id: string, dto: RestablecerRolRequest): Observable<RolExamenResponse> {
    return this._http.post<RolExamenResponse>(`${this._baseUrl}/${id}/restablecer`, dto).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al restablecer el rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public restaurarEstadoPrevio(id: string, dto?: { motivo?: string; estadoDestino?: string }): Observable<RolExamenResponse> {
    return this._http.post<RolExamenResponse>(`${this._baseUrl}/${id}/restaurar-previo`, dto || {}).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al restaurar el rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public listarAuditoria(id: string): Observable<AuditoriaRolExamen[]> {
    return this._http.get<AuditoriaRolExamen[]>(`${this._baseUrl}/${id}/auditoria`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al cargar la bitácora del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public reprogramarRango(request: ReprogramarRangoRequest): Observable<ReprogramarRangoResponse> {
    return this._http.post<ReprogramarRangoResponse>(`${this._baseUrl}/reprogramar-rango`, request).pipe(
      catchError(err => {
        console.error('[RolExamenService] Error al reprogramar rango masivo:', err);
        return throwError(() => err);
      })
    );
  }

  public verificarRegularizaciones(id: string, simular = false): Observable<ConciliacionEntregaResponse> {
    const params = simular ? '?simular=true' : '';
    return this._http.get<ConciliacionEntregaResponse>(`${this._baseUrl}/${id}/conciliacion-entrega${params}`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al verificar regularizaciones para el rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public guardarSnapshotEntrega(id: string, snapshotJson: string): Observable<void> {
    return this._http.put<void>(`${this._baseUrl}/${id}/snapshot-entrega`, { snapshotJson }).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al guardar snapshot de entrega para el rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public guardarConciliacionDevolucion(id: string, conciliacionJson: string): Observable<void> {
    return this._http.put<void>(`${this._baseUrl}/${id}/conciliacion-devolucion`, { conciliacionJson }).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al guardar conciliación de devolución para el rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Consulta en tiempo real las cuotas canceladas y estado de habilitación de un estudiante.
   */
  public consultarCuotasEstudiante(codigo: string): Observable<ConsultaCuotasEstudianteResponse> {
    const codLimpio = encodeURIComponent(codigo.trim());
    return this._http.get<ConsultaCuotasEstudianteResponse>(`/api/consulta-estudiante/${codLimpio}/cuotas`);
  }

  public obtenerRezagados(id: string): Observable<EstudianteRezagadoDto[]> {
    return this._http.get<EstudianteRezagadoDto[]>(`${this._baseUrl}/${id}/rezagados`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al listar rezagados del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public listarReprogramaciones(id: string): Observable<ReprogramacionProgramada[]> {
    return this._http.get<ReprogramacionProgramada[]>(`${this._baseUrl}/${id}/reprogramaciones`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al listar agendas reprogramadas del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public listarEstudiantesReprogramables(id: string): Observable<EstudianteReprogramable[]> {
    return this._http.get<EstudianteReprogramable[]>(`${this._baseUrl}/${id}/estudiantes-reprogramables`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al listar estudiantes reprogramables del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public programarReprogramacion(id: string, dto: ReprogramacionProgramadaRequest): Observable<ReprogramacionProgramada> {
    return this._http.post<ReprogramacionProgramada>(`${this._baseUrl}/${id}/reprogramaciones`, dto).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al programar reprogramación del rol ${id}:`, err);
        return throwError(() => err);
      })
    );
  }

  public actualizarReprogramacion(id: string, reprogId: number, dto: ReprogramacionProgramadaRequest): Observable<ReprogramacionProgramada> {
    return this._http.put<ReprogramacionProgramada>(`${this._baseUrl}/${id}/reprogramaciones/${reprogId}`, dto).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al actualizar reprogramación ${reprogId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public cancelarReprogramacion(id: string, reprogId: number): Observable<void> {
    return this._http.delete<void>(`${this._baseUrl}/${id}/reprogramaciones/${reprogId}`).pipe(
      catchError(err => {
        console.error(`[RolExamenService] Error al cancelar reprogramación ${reprogId}:`, err);
        return throwError(() => err);
      })
    );
  }
}
