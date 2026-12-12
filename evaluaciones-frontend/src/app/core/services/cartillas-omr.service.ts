import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface CartillaOmr {
  numeroOrden: number;
  codigoMateria: string;
  grupo: string;
  codigoEstudiante: string;
  nombreCompleto: string;
  estadoCalificacion?: string;
  observacion?: string;
  notaSobre60?: number;
  notaSobre100?: number;
  letraVariante?: string;
  cuadernilloPdfPath?: string;
  esIndividual?: boolean;
}

export interface SincronizacionNominaResponse {
  rolExamenId: string;
  totalEstudiantes: number;
  nuevosEstudiantes: number;
  codigosNuevos: string[];
  mensaje: string;
  preparacion: PreparacionCartillasOmr;
}

export interface PreparacionCartillasOmr {
  rolExamenId: string;
  carreraNombre: string;
  materiaCodigo: string;
  grupo: string;
  totalCartillas: number;
  estadoImpresion: 'PENDIENTE' | 'IMPRESO';
  impresoEn?: string;
  usuarioImpresion?: string;
  estudiantes: CartillaOmr[];
  estadoImpresionLista: 'PENDIENTE' | 'IMPRESO';
  listaImpresaEn?: string;
  usuarioImpresionLista?: string;
}

export interface LoteCartillasOmr {
  id: string;
  rolExamenId: string;
  estado: 'GENERADO' | 'IMPRESO' | 'ANULADO';
  totalCartillas: number;
  archivoPdfPath: string;
  generadoEn?: string;
  impresoEn?: string;
  usuarioImpresion?: string;
  cartillas: CartillaOmr[];
}

@Injectable({ providedIn: 'root' })
export class CartillasOmrService {
  private readonly _http = inject(HttpClient);

  public obtenerPreparacion(rolExamenId: string): Observable<PreparacionCartillasOmr> {
    return this._http.get<PreparacionCartillasOmr>(`/api/roles-examen/${rolExamenId}/cartillas/preparacion`);
  }

  public sincronizarNomina(rolExamenId: string): Observable<SincronizacionNominaResponse> {
    return this._http.post<SincronizacionNominaResponse>(
      `/api/roles-examen/${rolExamenId}/cartillas/sincronizar-nomina`,
      {}
    );
  }

  public imprimir(rolExamenId: string, codigoEstudiante?: string): Observable<Blob> {
    const params: Record<string, string> = {};
    if (codigoEstudiante && codigoEstudiante.trim()) {
      params['codigoEstudiante'] = codigoEstudiante.trim();
    }
    return this._http.post(`/api/roles-examen/${rolExamenId}/cartillas/imprimir`, {}, {
      params,
      responseType: 'blob'
    });
  }

  public imprimirLista(rolExamenId: string): Observable<Blob> {
    return this._http.post(`/api/roles-examen/${rolExamenId}/cartillas/imprimir-lista`, {}, {
      responseType: 'blob'
    });
  }

  public marcarImpresoTemporal(rolExamenId: string): Observable<PreparacionCartillasOmr> {
    return this._http.post<PreparacionCartillasOmr>(
      `/api/roles-examen/${rolExamenId}/cartillas/marcar-impreso`,
      {}
    );
  }

  public marcarListaImpresaTemporal(rolExamenId: string): Observable<PreparacionCartillasOmr> {
    return this._http.post<PreparacionCartillasOmr>(
      `/api/roles-examen/${rolExamenId}/cartillas/marcar-lista-impresa`,
      {}
    );
  }

  public obtenerUltimo(rolExamenId: string): Observable<LoteCartillasOmr | null> {
    return this._http.get<LoteCartillasOmr | null>(`/api/roles-examen/${rolExamenId}/cartillas/ultimo`);
  }

  public generar(rolExamenId: string): Observable<LoteCartillasOmr> {
    return this._http.post<LoteCartillasOmr>(`/api/roles-examen/${rolExamenId}/cartillas/generar`, {});
  }

  public marcarImpreso(rolExamenId: string, loteId: string): Observable<LoteCartillasOmr> {
    return this._http.post<LoteCartillasOmr>(
      `/api/roles-examen/${rolExamenId}/cartillas/lotes/${loteId}/marcar-impreso`,
      {}
    );
  }

  public generarExamenEstudiante(rolExamenId: string, codigoEstudiante: string, variante?: string): Observable<PreparacionCartillasOmr> {
    const params: Record<string, string> = {};
    if (variante) {
      params['variante'] = variante;
    }
    return this._http.post<PreparacionCartillasOmr>(
      `/api/roles-examen/${rolExamenId}/cartillas/estudiantes/${encodeURIComponent(codigoEstudiante)}/generar-examen`,
      {},
      { params }
    );
  }

  public simularEstudianteRezagado(rolExamenId: string): Observable<PreparacionCartillasOmr> {
    return this._http.post<PreparacionCartillasOmr>(
      `/api/roles-examen/${rolExamenId}/cartillas/simular-rezagado`,
      {}
    );
  }

  public obtenerVariantesDisponibles(rolExamenId: string): Observable<string[]> {
    return this._http.get<string[]>(
      `/api/roles-examen/${rolExamenId}/cartillas/variantes-disponibles`
    );
  }
}
