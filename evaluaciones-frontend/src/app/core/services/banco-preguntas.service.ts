import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

export interface BancoPreguntasResponse {
  id: string;
  rolExamenId: string;
  materiaCodigo: string;
  materiaNombre: string;
  grupo: string;
  tipoParcial: string;
  totalReactivos: number;
  facilesCount: number;
  mediasCount: number;
  dificilesCount: number;
  grupo1Count?: number;
  grupo2Count?: number;
  grupo3Count?: number;
  nombreArchivoExcel: string;
  hashSha256Integridad: string;
  estado: string;
  cuotasGruposAplicadas?: boolean;
  docenteAprobador: string;
  fechaAprobacion: string;
  estadoVerificacion?: string;
  observacionesVerificacion?: string;
  observacionesVerificacionPreguntas?: Record<string, string>;
}

export interface CargaBancoResponse {
  exito: boolean;
  mensaje: string;
  bancoPreguntasId?: string;
  rolExamenId: string;
  nuevoEstado?: string;
  totalReactivos?: number;
  facilesCount?: number;
  mediasCount?: number;
  dificilesCount?: number;
  grupo1Count?: number;
  grupo2Count?: number;
  grupo3Count?: number;
  cuotasGruposAplicadas?: boolean;
  hashSha256?: string;
  erroresValidacion: string[];
}

export interface OrigenFinalBancoResponse {
  esSegundaInstancia: boolean;
  finalEncontrado: boolean;
  finalSinCartilla: boolean;
  tieneBancoFinal: boolean;
  finalRolExamenId?: string;
  finalGrupo?: string;
  finalTotalPreguntas?: number;
  mensaje: string;
}

/**
 * Servicio frontend para consultar bancos de preguntas cargados en el backend.
 */
@Injectable({
  providedIn: 'root'
})
export class BancoPreguntasService {
  private readonly _http = inject(HttpClient);
  private readonly _baseUrl = '/api/bancos-preguntas';

  public obtenerPorRol(rolExamenId: string): Observable<BancoPreguntasResponse> {
    return this._http.get<BancoPreguntasResponse>(`${this._baseUrl}/${rolExamenId}`).pipe(
      catchError(err => {
        console.error('[BancoPreguntasService] Error al obtener banco:', err);
        return throwError(() => err);
      })
    );
  }

  public obtenerOrigenFinal(rolExamenId: string): Observable<OrigenFinalBancoResponse> {
    return this._http.get<OrigenFinalBancoResponse>(`${this._baseUrl}/${rolExamenId}/origen-final`).pipe(
      catchError(err => throwError(() => err))
    );
  }

  public reutilizarBancoFinal(rolExamenId: string): Observable<CargaBancoResponse> {
    return this._http.post<CargaBancoResponse>(`${this._baseUrl}/${rolExamenId}/reutilizar-final`, {}).pipe(
      catchError(err => throwError(() => err))
    );
  }

  public cargarPorRol(
    rolExamenId: string,
    file: File,
    docenteAprobador?: string
  ): Observable<CargaBancoResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (docenteAprobador) {
      formData.append('docenteAprobador', docenteAprobador);
    }

    return this._http.post<CargaBancoResponse>(`${this._baseUrl}/${rolExamenId}/upload`, formData).pipe(
      catchError(err => {
        console.error(`[BancoPreguntasService] Error al cargar banco para rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public eliminarPorRol(rolExamenId: string, confirmacion: string, usuario?: string): Observable<void> {
    let params = { confirmacion } as Record<string, string>;
    if (usuario) params['usuario'] = usuario;
    return this._http.delete<void>(`${this._baseUrl}/${rolExamenId}`, { params }).pipe(
      catchError(err => {
        console.error(`[BancoPreguntasService] Error al eliminar banco del rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public diagnosticarCifradoAdmin(): Observable<DiagnosticoBancosResponse> {
    return this._http.get<DiagnosticoBancosResponse>(`${this._baseUrl}/admin/diagnostico-cifrado`).pipe(
      catchError(err => {
        console.error('[BancoPreguntasService] Error al diagnosticar cifrado de bancos:', err);
        return throwError(() => err);
      })
    );
  }

  public diagnosticarCifradoPorRolAdmin(rolExamenId: string): Observable<DiagnosticoBancosResponse> {
    return this._http.get<DiagnosticoBancosResponse>(`${this._baseUrl}/admin/diagnostico-cifrado/${rolExamenId}`).pipe(
      catchError(err => {
        console.error(`[BancoPreguntasService] Error al diagnosticar cifrado del rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public repararCifradoAdmin(bancoIds?: string[]): Observable<ReparacionBancosResponse> {
    return this._http.post<ReparacionBancosResponse>(
      `${this._baseUrl}/admin/reparar-cifrado`,
      { bancoIds: bancoIds ?? null }
    ).pipe(
      catchError(err => {
        console.error('[BancoPreguntasService] Error al reparar cifrado de bancos:', err);
        return throwError(() => err);
      })
    );
  }
}

export interface DiagnosticoBancoItem {
  bancoId: string;
  rolExamenId: string;
  sedeCodigo: string;
  sedeNombre: string;
  carreraNombre: string;
  materiaCodigo: string;
  materiaNombre: string;
  grupo: string;
  tipoParcial: string;
  fechaDisplay: string;
  estadoFlujo: string;
  estadoVerificacion: string | null;
  recuperable: boolean;
  rolExamenIdOrigen: string | null;
  sedeOrigen?: string | null;
  carreraOrigen?: string | null;
  materiaCodigoBanco?: string | null;
  materiaNombreBanco?: string | null;
  grupoBanco?: string | null;
  docenteRolActual?: string | null;
  docenteBanco?: string | null;
  alertaCoincidencia?: string | null;
  detalleError: string | null;
}

export interface DiagnosticoBancosResponse {
  totalEscaneados: number;
  totalAfectados: number;
  totalRecuperables: number;
  items: DiagnosticoBancoItem[];
}

export interface ReparacionBancosResponse {
  reparados: number;
  omitidos: number;
  errores: string[];
  detalles: string[];
}
