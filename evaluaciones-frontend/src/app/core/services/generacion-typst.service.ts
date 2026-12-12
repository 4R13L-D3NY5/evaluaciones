import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, defaultIfEmpty, filter, switchMap, take } from 'rxjs/operators';
import { interval } from 'rxjs';
import {
  GeneracionTypstRequest,
  GeneracionTypstResultado,
  GeneracionColaResponse,
  DocumentoExamen,
  ConfiguracionGeneracion,
  PrevisualizacionTypstRequest,
  GeneracionHistorialItem,
  RestaurarGeneracionResponse
} from '../models/generacion-typst.model';

/**
 * Servicio frontend para la generación de exámenes Typst.
 * Envía la solicitud al backend (que publica en RabbitMQ)
 * y consulta/escucha el resultado hasta que termine.
 */
@Injectable({
  providedIn: 'root'
})
export class GeneracionTypstService {
  private readonly _http = inject(HttpClient);
  private readonly _baseUrl = '/api/generacion-typst';

  /**
   * Envía la solicitud de generación al backend.
   * El backend debe publicar el payload en la cola
   * evaluaciones.generacion.typst y devolver el jobId.
   */
  public solicitarGeneracion(request: GeneracionTypstRequest): Observable<{ jobId: string }> {
    return this._http.post<{ jobId: string }>(this._baseUrl, request).pipe(
      catchError(err => {
        console.error('[GeneracionTypstService] Error al solicitar generación:', err);
        return throwError(() => err);
      })
    );
  }

  public solicitarPrevisualizacion(request: PrevisualizacionTypstRequest): Observable<GeneracionTypstResultado> {
    return this._http.post<GeneracionTypstResultado>(`${this._baseUrl}/previsualizacion`, request).pipe(
      catchError(err => {
        console.error('[GeneracionTypstService] Error al solicitar previsualización Typst:', err);
        return throwError(() => err);
      })
    );
  }

  public solicitarGeneracionRezagados(request: {
    rolExamenId: string;
    seaGroupId?: string;
    codigosEstudiantes: string[];
    cantidadVariantes?: number;
    cantidadPreguntas?: number;
  }): Observable<GeneracionTypstResultado> {
    return this._http.post<GeneracionTypstResultado>(`${this._baseUrl}/rezagados`, request).pipe(
      catchError(err => {
        console.error('[GeneracionTypstService] Error al solicitar generación para rezagados:', err);
        return throwError(() => err);
      })
    );
  }

  public descargarArchivo(path: string): Observable<Blob> {
    return this._http.get('/api/archivos', {
      params: { path },
      responseType: 'blob'
    });
  }

  /**
   * Consulta el resultado de un job de generación.
   * El backend lee la cola evaluaciones.generacion.resultado
   * o el estado persistido del job.
   */
  public consultarResultado(jobId: string): Observable<GeneracionTypstResultado> {
    return this._http.get<GeneracionTypstResultado>(`${this._baseUrl}/${jobId}/resultado`).pipe(
      catchError(err => {
        console.error(`[GeneracionTypstService] Error al consultar resultado ${jobId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public consultarCola(): Observable<GeneracionColaResponse> {
    return this._http.get<GeneracionColaResponse>(`${this._baseUrl}/cola`).pipe(
      catchError(err => {
        console.error('[GeneracionTypstService] Error al consultar la cola:', err);
        return throwError(() => err);
      })
    );
  }

  public consultarDocumentoExamen(rolExamenId: string): Observable<DocumentoExamen> {
    return this._http.get<DocumentoExamen>(`${this._baseUrl}/roles/${rolExamenId}/documento`).pipe(
      catchError(err => {
        console.error(`[GeneracionTypstService] Error al consultar el PDF del rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public listarDocumentosExamen(rolExamenId: string): Observable<DocumentoExamen[]> {
    return this._http.get<DocumentoExamen[]>(`${this._baseUrl}/roles/${rolExamenId}/documentos`).pipe(
      catchError(err => {
        console.error(`[GeneracionTypstService] Error al listar los PDFs del rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public consultarConfiguracion(rolExamenId: string): Observable<ConfiguracionGeneracion> {
    return this._http.get<ConfiguracionGeneracion>(`${this._baseUrl}/roles/${rolExamenId}/configuracion`).pipe(
      catchError(err => {
        console.error(`[GeneracionTypstService] Error al consultar configuración del rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public listarHistorial(rolExamenId: string): Observable<GeneracionHistorialItem[]> {
    return this._http.get<GeneracionHistorialItem[]>(`${this._baseUrl}/roles/${rolExamenId}/historial`).pipe(
      catchError(err => {
        console.error(`[GeneracionTypstService] Error al consultar historial del rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  public restaurarGeneracion(rolExamenId: string, jobId: string): Observable<RestaurarGeneracionResponse> {
    return this._http.post<RestaurarGeneracionResponse>(`${this._baseUrl}/roles/${rolExamenId}/restaurar/${jobId}`, {}).pipe(
      catchError(err => {
        console.error(`[GeneracionTypstService] Error al restaurar versión ${jobId} para rol ${rolExamenId}:`, err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Polling simple hasta recibir COMPLETADO o cualquier estado de error.
   * Por defecto consulta cada 2 segundos durante un máximo de 60 intentos.
   */
  public esperarResultado(
    jobId: string,
    intervalMs = 2000,
    maxIntentos = 60
  ): Observable<GeneracionTypstResultado> {
    return interval(intervalMs).pipe(
      take(maxIntentos),
      switchMap(() => this.consultarResultado(jobId)),
      filter(resultado => resultado.estado === 'COMPLETADO' || String(resultado.estado || '').startsWith('ERROR')),
      take(1),
      defaultIfEmpty({
        jobId,
        rolExamenId: '',
        estado: 'ERROR',
        mensaje: 'La generación tardó demasiado y no devolvió un resultado. Consulta la información del examen antes de intentar nuevamente.',
        variantes: [],
        mapeos: []
      }),
      catchError(err => throwError(() => err))
    );
  }
}
