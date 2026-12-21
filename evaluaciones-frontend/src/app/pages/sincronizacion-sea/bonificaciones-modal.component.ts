import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';
import { SincronizacionSeaService } from '../../core/services/sincronizacion-sea.service';
import { BonificacionEstudianteDetalle, BonificacionEstudianteInput, LoteBonificacion } from '../../core/models/sincronizacion-sea.models';

interface FilaBonificacionParseada {
  fila: number;
  nombreEstudiante: string;
  codigoEstudiante: string;
  materiaCodigo: string;
  grupo: string;
  verificacion: string;
  esRojo: boolean;
  estado: 'LISTO' | 'DUPLICADO' | 'INVALIDO';
  detalle: string;
}

@Component({
  selector: 'app-bonificaciones-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (visible) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
        <div class="bg-card border border-border rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scale-in">
          <!-- Cabecera -->
          <div class="px-5 py-4 border-b border-border bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/30 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-3">
              <div class="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <i class="pi pi-plus-circle text-lg"></i>
              </div>
              <div>
                <h3 class="text-sm font-black text-foreground">Bonificaciones / Puntos Extra para Sincronización SEA</h3>
                <p class="text-[11px] text-muted-foreground">
                  Sede: <strong>{{ sedeCodigo }}</strong> · Carrera: <strong>{{ carreraCodigo }}</strong> · No modifica las notas originales del examen.
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="cerrar()"
              class="h-8 w-8 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer">
              <i class="pi pi-times text-sm"></i>
            </button>
          </div>

          <!-- Tabs -->
          <div class="px-5 pt-3 border-b border-border bg-muted/20 flex items-center gap-2 shrink-0">
            <button
              type="button"
              (click)="tabActiva.set('importar')"
              [class]="tabActiva() === 'importar' ? 'border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-card' : 'border-transparent text-muted-foreground hover:text-foreground'"
              class="px-4 py-2 text-xs font-black border-b-2 rounded-t-lg cursor-pointer transition-colors">
              <i class="pi pi-file-excel mr-1.5"></i>Importar Excel
            </button>
            <button
              type="button"
              (click)="tabActiva.set('lotes'); cargarLotes()"
              [class]="tabActiva() === 'lotes' ? 'border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-card' : 'border-transparent text-muted-foreground hover:text-foreground'"
              class="px-4 py-2 text-xs font-black border-b-2 rounded-t-lg cursor-pointer transition-colors">
              <i class="pi pi-list mr-1.5"></i>Lotes importados ({{ lotes().length }})
            </button>
          </div>

          <!-- Cuerpo -->
          <div class="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
            @if (errorMensaje()) {
              <div class="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 font-semibold flex items-center gap-2">
                <i class="pi pi-exclamation-triangle"></i>
                <span>{{ errorMensaje() }}</span>
              </div>
            }
            @if (exitoMensaje()) {
              <div class="p-3 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold flex items-center gap-2">
                <i class="pi pi-check-circle"></i>
                <span>{{ exitoMensaje() }}</span>
              </div>
            }

            @if (tabActiva() === 'importar') {
              <!-- Parámetros del lote -->
              <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 rounded-xl border border-border bg-muted/20">
                <div class="sm:col-span-5 space-y-1">
                  <label class="text-[10px] font-black uppercase text-muted-foreground">Motivo / Nombre del evento *</label>
                  <input
                    type="text"
                    maxlength="180"
                    placeholder="Ej. Congreso de Epilepsia"
                    [ngModel]="motivo()"
                    (ngModelChange)="motivo.set($event)"
                    class="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-semibold" />
                </div>

                <div class="sm:col-span-2 space-y-1">
                  <label class="text-[10px] font-black uppercase text-muted-foreground">Puntos pond. *</label>
                  <input
                    type="number"
                    min="0.01"
                    max="30"
                    step="0.5"
                    [ngModel]="puntosPonderados()"
                    (ngModelChange)="puntosPonderados.set(+$event || 0)"
                    class="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-black font-mono" />
                </div>

                <div class="sm:col-span-2 space-y-1">
                  <label class="text-[10px] font-black uppercase text-muted-foreground" title="Puntaje que representa este examen sobre la nota final (ej. Final: 30, 1er/2do Parcial: 12)">Pond. examen (pts)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    placeholder="30"
                    [ngModel]="porcentajeExamen()"
                    (ngModelChange)="porcentajeExamen.set(+$event || 30)"
                    class="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-bold font-mono" />
                </div>

                <div class="sm:col-span-3 space-y-1">
                  <label class="text-[10px] font-black uppercase text-muted-foreground">Examen destino</label>
                  <select
                    [ngModel]="tipoParcial()"
                    (ngModelChange)="alCambiarTipoParcial($event)"
                    class="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs font-bold">
                    <option value="FINAL">Examen Final (30 pts)</option>
                    <option value="PRIMER_PARCIAL">1er Parcial (12 pts)</option>
                    <option value="SEGUNDO_PARCIAL">2do Parcial (12 pts)</option>
                    <option value="SEGUNDA_INSTANCIA">2da Instancia</option>
                  </select>
                </div>

                <div class="sm:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div class="text-[11px] text-emerald-800 dark:text-emerald-300 font-bold">
                    Equivalencia automática sobre 100:
                    <span class="font-mono px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60">+{{ equivalenciaSobre100() }} pts</span>
                    <span class="text-muted-foreground font-normal ml-1">({{ puntosPonderados() }} × 100 / {{ porcentajeExamen() }}) · Tope final SEA: 100.</span>
                  </div>

                  <label class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      [ngModel]="excluirRojos()"
                      (ngModelChange)="excluirRojos.set($event); recalcularEstados()"
                      class="rounded border-border text-rose-600 cursor-pointer" />
                    <span>Excluir filas con nombre en rojo</span>
                  </label>
                </div>
              </div>

              <!-- Selector Excel -->
              <div class="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20">
                <div>
                  <div class="font-black text-foreground">
                    {{ nombreArchivo() || 'Selecciona el archivo Excel (.xlsx) del taller o congreso' }}
                  </div>
                  <div class="text-[11px] text-muted-foreground">
                    Detecta automáticamente columnas: <span class="font-mono">SIGLA SEA</span>, <span class="font-mono">GRUPO TEÓRICO SEA</span>, <span class="font-mono">CÓDIGO ESTUDIANTE SEA</span>, <span class="font-mono">NOMBRE COMPLETO</span> y <span class="font-mono">VERIFICACIÓN</span>.
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <input
                    #excelInput
                    type="file"
                    accept=".xlsx,.xls"
                    (change)="onFileSelected($event)"
                    class="hidden" />
                  <button
                    type="button"
                    (click)="excelInput.click()"
                    class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer flex items-center gap-1.5">
                    <i class="pi pi-upload text-xs"></i>
                    <span>{{ nombreArchivo() ? 'Cambiar Excel' : 'Cargar Excel' }}</span>
                  </button>
                </div>
              </div>

              <!-- Vista previa -->
              @if (filas().length > 0) {
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div class="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <span class="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Listos p/ importar</span>
                    <span class="text-base font-black text-emerald-800 dark:text-emerald-200">{{ totalListos() }}</span>
                  </div>
                  <div class="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                    <span class="block text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">Duplicados omitidos</span>
                    <span class="text-base font-black text-amber-800 dark:text-amber-200">{{ totalDuplicados() }}</span>
                  </div>
                  <div class="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800">
                    <span class="block text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">Sin código / Omitidos</span>
                    <span class="text-base font-black text-rose-800 dark:text-rose-200">{{ totalInvalidos() }}</span>
                  </div>
                  <div class="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-border">
                    <span class="block text-[10px] font-bold uppercase text-muted-foreground">Nombres en rojo</span>
                    <span class="text-base font-black text-rose-600">{{ totalRojos() }}</span>
                  </div>
                </div>

                <div class="border border-border rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                  <table class="w-full text-left border-collapse text-[11px]">
                    <thead class="sticky top-0 bg-muted/90 text-[10px] font-extrabold uppercase text-muted-foreground border-b border-border">
                      <tr>
                        <th class="py-2 px-3">Fila</th>
                        <th class="py-2 px-3">Código SEA</th>
                        <th class="py-2 px-3">Estudiante</th>
                        <th class="py-2 px-3">Sigla</th>
                        <th class="py-2 px-3">Grupo</th>
                        <th class="py-2 px-3">Estado</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border">
                      @for (f of filas(); track f.fila) {
                        <tr [class.opacity-60]="f.estado !== 'LISTO'">
                          <td class="py-1.5 px-3 font-mono text-muted-foreground">{{ f.fila }}</td>
                          <td class="py-1.5 px-3 font-mono font-bold">{{ f.codigoEstudiante || '—' }}</td>
                          <td class="py-1.5 px-3 font-semibold" [class.text-rose-600]="f.esRojo">
                            {{ f.nombreEstudiante || '—' }}
                            @if (f.esRojo) {
                              <span class="ml-1 px-1 py-0.2 rounded bg-rose-100 text-rose-700 text-[9px] font-black">ROJO</span>
                            }
                          </td>
                          <td class="py-1.5 px-3 font-mono">{{ f.materiaCodigo || '—' }}</td>
                          <td class="py-1.5 px-3 font-mono">{{ f.grupo || '—' }}</td>
                          <td class="py-1.5 px-3">
                            @if (f.estado === 'LISTO') {
                              <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black text-[9px]">LISTO</span>
                            } @else if (f.estado === 'DUPLICADO') {
                              <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-black text-[9px]">DUPLICADO</span>
                            } @else {
                              <span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black text-[9px]" [title]="f.detalle">{{ f.detalle }}</span>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            } @else {
              <!-- Lotes importados -->
              @if (loteSeleccionado()) {
                <!-- Detalle de estudiantes por lote / evento con filtro de grupo -->
                <div class="space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30">
                    <div class="flex items-center gap-2.5">
                      <button
                        type="button"
                        (click)="cerrarDetalleLote()"
                        class="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-bold cursor-pointer">
                        <i class="pi pi-arrow-left text-[10px] mr-1"></i>Volver
                      </button>
                      <div>
                        <div class="text-xs font-black text-foreground flex items-center gap-2">
                          <span>{{ loteSeleccionado()?.motivo }}</span>
                          <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black font-mono">+{{ loteSeleccionado()?.puntosPonderados }} pts pond.</span>
                          <span class="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold">{{ loteSeleccionado()?.tipoParcial }}</span>
                        </div>
                        <div class="text-[10px] text-muted-foreground">
                          {{ loteSeleccionado()?.totalEstudiantes }} estudiantes en {{ gruposDelLote().length }} grupo(s) · {{ loteSeleccionado()?.activo ? 'ACTIVO' : 'ANULADO' }}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div class="sm:col-span-5">
                      <label class="text-[10px] font-black uppercase text-muted-foreground block mb-1">Filtrar por grupo</label>
                      <select
                        [ngModel]="grupoFiltroDetalle()"
                        (ngModelChange)="grupoFiltroDetalle.set($event)"
                        class="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs font-bold cursor-pointer">
                        <option value="TODOS">Todos los grupos ({{ detalleEstudiantes().length }})</option>
                        @for (grp of gruposDelLote(); track grp.clave) {
                          <option [value]="grp.clave">{{ grp.materiaCodigo }} · {{ grp.grupo }} ({{ grp.cantidad }})</option>
                        }
                      </select>
                    </div>
                    <div class="sm:col-span-7">
                      <label class="text-[10px] font-black uppercase text-muted-foreground block mb-1">Buscar estudiante</label>
                      <input
                        type="text"
                        placeholder="Buscar por código, nombre, materia o grupo..."
                        [ngModel]="busquedaDetalle()"
                        (ngModelChange)="busquedaDetalle.set($event)"
                        class="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-semibold" />
                    </div>
                  </div>

                  @if (cargandoDetalle()) {
                    <div class="p-8 text-center text-muted-foreground">
                      <i class="pi pi-spin pi-spinner mr-2"></i>Cargando estudiantes del evento...
                    </div>
                  } @else if (detalleEstudiantesFiltrados().length === 0) {
                    <div class="p-8 text-center text-muted-foreground border border-dashed border-border rounded-xl">
                      No hay estudiantes que coincidan con el filtro seleccionado.
                    </div>
                  } @else {
                    <div class="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                      <span>Mostrando <strong class="text-foreground">{{ detalleEstudiantesFiltrados().length }}</strong> de {{ detalleEstudiantes().length }} estudiante(s).</span>
                      @if (grupoFiltroDetalle() !== 'TODOS') {
                        <button type="button" (click)="grupoFiltroDetalle.set('TODOS')" class="text-emerald-700 hover:underline font-bold cursor-pointer">
                          Ver todos los grupos
                        </button>
                      }
                    </div>
                    <div class="border border-border rounded-xl overflow-hidden max-h-[360px] overflow-y-auto">
                      <table class="w-full text-left border-collapse text-xs">
                        <thead class="sticky top-0 bg-muted z-10">
                          <tr class="text-[10px] font-extrabold uppercase text-muted-foreground border-b border-border">
                            <th class="py-2 px-3 w-10">#</th>
                            <th class="py-2 px-3">Código</th>
                            <th class="py-2 px-3">Estudiante</th>
                            <th class="py-2 px-3 text-center">Materia</th>
                            <th class="py-2 px-3 text-center">Grupo</th>
                            <th class="py-2 px-3">Observación</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-border">
                          @for (est of detalleEstudiantesFiltrados(); track est.id; let i = $index) {
                            <tr class="hover:bg-muted/30">
                              <td class="py-2 px-3 text-muted-foreground font-mono text-[10px]">{{ i + 1 }}</td>
                              <td class="py-2 px-3 font-mono font-bold text-foreground">{{ est.codigoEstudiante }}</td>
                              <td class="py-2 px-3 font-semibold text-foreground">{{ est.nombreEstudiante || '—' }}</td>
                              <td class="py-2 px-3 text-center font-mono font-bold text-primary">{{ est.materiaCodigo }}</td>
                              <td class="py-2 px-3 text-center font-bold">{{ est.grupo }}</td>
                              <td class="py-2 px-3 text-[11px] text-muted-foreground">{{ est.observacion || '—' }}</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>
              } @else if (cargandoLotes()) {
                <div class="p-8 text-center text-muted-foreground">
                  <i class="pi pi-spin pi-spinner text-xl mb-2"></i>
                  <p class="font-bold">Cargando lotes de bonificaciones...</p>
                </div>
              } @else if (lotes().length === 0) {
                <div class="p-8 text-center text-muted-foreground border border-dashed border-border rounded-xl">
                  No hay lotes de bonificaciones importados para {{ sedeCodigo }} / {{ carreraCodigo }}.
                </div>
              } @else {
                <div class="border border-border rounded-xl overflow-hidden">
                  <table class="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr class="bg-muted/60 text-[10px] font-extrabold uppercase text-muted-foreground border-b border-border">
                        <th class="py-2.5 px-3">Motivo / Evento</th>
                        <th class="py-2.5 px-3 text-center">Parcial</th>
                        <th class="py-2.5 px-3 text-center">Pts Pond.</th>
                        <th class="py-2.5 px-3 text-center">+Sobre 100</th>
                        <th class="py-2.5 px-3 text-center">Estudiantes</th>
                        <th class="py-2.5 px-3 text-center">Estado</th>
                        <th class="py-2.5 px-3 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border">
                      @for (lote of lotes(); track lote.id) {
                        <tr [class.opacity-55]="!lote.activo">
                          <td class="py-2.5 px-3">
                            <div class="font-bold text-foreground">{{ lote.motivo }}</div>
                            <div class="text-[10px] text-muted-foreground">
                              {{ lote.nombreArchivo || 'Excel' }} · Por {{ lote.creadoPor }} · {{ formatearFecha(lote.creadoEn) }}
                            </div>
                          </td>
                          <td class="py-2.5 px-3 text-center font-semibold">{{ lote.tipoParcial }}</td>
                          <td class="py-2.5 px-3 text-center font-black font-mono text-emerald-700">+{{ lote.puntosPonderados }}</td>
                          <td class="py-2.5 px-3 text-center font-mono">+{{ lote.equivalenciaSobre100 }}</td>
                          <td class="py-2.5 px-3 text-center font-bold">{{ lote.totalEstudiantes }}</td>
                          <td class="py-2.5 px-3 text-center">
                            @if (lote.activo) {
                              <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">ACTIVO</span>
                            } @else {
                              <span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-black">ANULADO</span>
                            }
                          </td>
                          <td class="py-2.5 px-3 text-right">
                            <div class="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                (click)="verEstudiantesLote(lote)"
                                class="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-black cursor-pointer">
                                <i class="pi pi-users text-[9px] mr-1"></i>Ver estudiantes
                              </button>
                              @if (lote.activo) {
                                <button
                                  type="button"
                                  (click)="anularLote(lote)"
                                  [disabled]="guardando()"
                                  class="px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-black cursor-pointer disabled:opacity-50">
                                  <i class="pi pi-trash text-[9px] mr-1"></i>Anular
                                </button>
                              } @else {
                                <span class="text-[10px] text-muted-foreground">Por {{ lote.anuladoPor || '—' }}</span>
                              }
                            </div>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            }
          </div>

          <!-- Pie -->
          <div class="px-5 py-3.5 border-t border-border bg-muted/30 flex items-center justify-between shrink-0">
            <span class="text-[11px] text-muted-foreground">
              Los bonos se suman automáticamente al previsualizar y sincronizar notas al SEA (nunca a ausentes).
            </span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="cerrar()"
                class="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold cursor-pointer">
                Cerrar
              </button>
              @if (tabActiva() === 'importar') {
                <button
                  type="button"
                  (click)="confirmarImportacion()"
                  [disabled]="guardando() || totalListos() === 0 || !motivo().trim() || puntosPonderados() <= 0"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5">
                  @if (guardando()) {
                    <i class="pi pi-spin pi-spinner text-xs"></i>
                    <span>Importando...</span>
                  } @else {
                    <i class="pi pi-check text-xs"></i>
                    <span>Guardar bono ({{ totalListos() }})</span>
                  }
                </button>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `
})
export class BonificacionesModalComponent implements OnChanges {
  private readonly syncService = inject(SincronizacionSeaService);

  @Input() visible = false;
  @Input() sedeCodigo = '';
  @Input() carreraCodigo = '';
  @Input() tipoParcialInicial = 'FINAL';
  @Output() closed = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();

  public readonly tabActiva = signal<'importar' | 'lotes'>('importar');
  public readonly motivo = signal('');
  public readonly puntosPonderados = signal(2);
  public readonly porcentajeExamen = signal(30);
  public readonly tipoParcial = signal('FINAL');
  public readonly excluirRojos = signal(false);
  public readonly nombreArchivo = signal('');
  public readonly filas = signal<FilaBonificacionParseada[]>([]);
  public readonly lotes = signal<LoteBonificacion[]>([]);
  public readonly cargandoLotes = signal(false);
  public readonly loteSeleccionado = signal<LoteBonificacion | null>(null);
  public readonly detalleEstudiantes = signal<BonificacionEstudianteDetalle[]>([]);
  public readonly cargandoDetalle = signal(false);
  public readonly grupoFiltroDetalle = signal<string>('TODOS');
  public readonly busquedaDetalle = signal<string>('');
  public readonly guardando = signal(false);
  public readonly errorMensaje = signal<string | null>(null);
  public readonly exitoMensaje = signal<string | null>(null);

  public readonly equivalenciaSobre100 = computed(() => {
    const pts = this.puntosPonderados();
    const pct = this.porcentajeExamen();
    if (!pts || pts <= 0 || !pct || pct <= 0) return '0.00';
    return ((pts * 100) / pct).toFixed(2);
  });

  public readonly totalListos = computed(() => this.filas().filter(f => f.estado === 'LISTO').length);
  public readonly totalDuplicados = computed(() => this.filas().filter(f => f.estado === 'DUPLICADO').length);
  public readonly totalInvalidos = computed(() => this.filas().filter(f => f.estado === 'INVALIDO').length);
  public readonly totalRojos = computed(() => this.filas().filter(f => f.esRojo).length);

  public readonly gruposDelLote = computed(() => {
    const mapa = new Map<string, { clave: string; materiaCodigo: string; grupo: string; cantidad: number }>();
    for (const est of this.detalleEstudiantes()) {
      const mat = (est.materiaCodigo || '').trim().toUpperCase();
      const grp = (est.grupo || '').trim().toUpperCase();
      const clave = `${mat}|${grp}`;
      const actual = mapa.get(clave);
      if (actual) {
        actual.cantidad++;
      } else {
        mapa.set(clave, { clave, materiaCodigo: mat, grupo: grp, cantidad: 1 });
      }
    }
    return Array.from(mapa.values()).sort((a, b) => a.clave.localeCompare(b.clave));
  });

  public readonly detalleEstudiantesFiltrados = computed(() => {
    const grupo = this.grupoFiltroDetalle();
    const q = this.busquedaDetalle().trim().toLowerCase();
    return this.detalleEstudiantes().filter(est => {
      if (grupo !== 'TODOS') {
        const clave = `${(est.materiaCodigo || '').trim().toUpperCase()}|${(est.grupo || '').trim().toUpperCase()}`;
        if (clave !== grupo) return false;
      }
      if (!q) return true;
      return (
        (est.codigoEstudiante || '').toLowerCase().includes(q) ||
        (est.nombreEstudiante || '').toLowerCase().includes(q) ||
        (est.materiaCodigo || '').toLowerCase().includes(q) ||
        (est.grupo || '').toLowerCase().includes(q)
      );
    });
  });

  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.errorMensaje.set(null);
      this.exitoMensaje.set(null);
      const inicial = this.tipoParcialInicial === 'TODOS' ? 'FINAL' : (this.tipoParcialInicial || 'FINAL');
      this.alCambiarTipoParcial(inicial);
      this.cargarLotes();
    }
  }

  public alCambiarTipoParcial(tipo: string): void {
    this.tipoParcial.set(tipo);
    if (tipo === 'PRIMER_PARCIAL' || tipo === 'SEGUNDO_PARCIAL') {
      this.porcentajeExamen.set(12);
    } else if (tipo === 'FINAL') {
      this.porcentajeExamen.set(30);
    }
  }

  public cargarLotes(): void {
    if (!this.sedeCodigo || !this.carreraCodigo) return;
    this.cargandoLotes.set(true);
    this.syncService.listarLotesBonificaciones(this.sedeCodigo, this.carreraCodigo, 'TODOS').subscribe({
      next: data => {
        this.lotes.set(data || []);
        this.cargandoLotes.set(false);
      },
      error: err => {
        this.cargandoLotes.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudieron consultar los lotes de bonificaciones.');
      }
    });
  }

  public async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    this.nombreArchivo.set(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', cellStyles: true });
      const sheetName = wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      const ref = ws['!ref'];
      if (!ref) {
        this.errorMensaje.set('El archivo Excel no contiene datos.');
        return;
      }
      const range = XLSX.utils.decode_range(ref);

      // Detectar automáticamente fila de encabezados (primeras 5 filas)
      let headerRow = -1;
      let colSigla = -1;
      let colGrupo = -1;
      let colCodigoSea = -1;
      let colCodigoAlt = -1;
      let colNombre = -1;
      let colVerificacion = -1;

      for (let r = range.s.r; r <= Math.min(range.s.r + 5, range.e.r); r++) {
        let sIdx = -1, gIdx = -1, csIdx = -1, caIdx = -1, nIdx = -1, vIdx = -1;
        for (let c = range.s.c; c <= range.e.c; c++) {
          const cell = ws[XLSX.utils.encode_cell({ r, c })];
          const txt = this.normalizarTexto(String(cell?.v ?? ''));
          if (!txt) continue;
          if (txt.includes('SIGLA')) sIdx = c;
          else if (txt.includes('GRUPO') && (txt.includes('SEA') || txt.includes('TEORICO'))) gIdx = c;
          else if (txt.includes('GRUPO') && gIdx === -1) gIdx = c;
          else if (txt.includes('CODIGO') && txt.includes('SEA')) csIdx = c;
          else if (txt.includes('CODIGO') && !txt.includes('FACTURA') && caIdx === -1) caIdx = c;
          else if (txt.includes('NOMBRE') && nIdx === -1) nIdx = c;
          else if (txt.includes('VERIFICAC')) vIdx = c;
        }
        if (sIdx >= 0 && gIdx >= 0 && (csIdx >= 0 || caIdx >= 0)) {
          headerRow = r;
          colSigla = sIdx;
          colGrupo = gIdx;
          colCodigoSea = csIdx;
          colCodigoAlt = caIdx;
          colNombre = nIdx;
          colVerificacion = vIdx;
          break;
        }
      }

      if (headerRow < 0) {
        this.errorMensaje.set('No se encontraron las columnas SIGLA SEA, GRUPO TEÓRICO SEA y CÓDIGO ESTUDIANTE SEA en el archivo.');
        this.filas.set([]);
        return;
      }

      const parseadas: FilaBonificacionParseada[] = [];
      for (let r = headerRow + 1; r <= range.e.r; r++) {
        const leer = (col: number): string => {
          if (col < 0) return '';
          const cell = ws[XLSX.utils.encode_cell({ r, c: col })];
          return cell?.v !== undefined && cell?.v !== null ? String(cell.v).trim() : '';
        };
        const sigla = leer(colSigla).toUpperCase();
        const grupo = leer(colGrupo).toUpperCase();
        const codSea = colCodigoSea >= 0 ? leer(colCodigoSea) : '';
        const cod = (codSea || (colCodigoSea < 0 ? leer(colCodigoAlt) : '')).replace(/\D+/g, '');
        const nombre = leer(colNombre);
        const verif = leer(colVerificacion);

        if (!sigla && !grupo && !cod && !nombre) continue;
        if (sigla === 'SIGLA SEA' || grupo === 'GRUPO TEÓRICO SEA') continue;

        const esRojo = colNombre >= 0 && this.esCeldaTextoRojo(ws[XLSX.utils.encode_cell({ r, c: colNombre })]);
        parseadas.push({
          fila: r + 1,
          nombreEstudiante: nombre,
          codigoEstudiante: cod,
          materiaCodigo: sigla,
          grupo,
          verificacion: verif,
          esRojo,
          estado: 'LISTO',
          detalle: ''
        });
      }

      this.filas.set(parseadas);
      this.recalcularEstados();
    } catch (err) {
      console.error('Error leyendo Excel de bonificaciones:', err);
      this.errorMensaje.set('No se pudo leer el archivo Excel. Verificá que sea un .xlsx válido.');
    }
  }

  public recalcularEstados(): void {
    const excluir = this.excluirRojos();
    const vistos = new Set<string>();
    const actualizadas = this.filas().map(f => {
      if (excluir && f.esRojo) {
        return { ...f, estado: 'INVALIDO' as const, detalle: 'Nombre en rojo (excluido)' };
      }
      if (!f.codigoEstudiante || !f.materiaCodigo || !f.grupo) {
        return {
          ...f,
          estado: 'INVALIDO' as const,
          detalle: f.verificacion || 'Sin código/grupo SEA'
        };
      }
      const key = `${f.codigoEstudiante}|${f.materiaCodigo}|${f.grupo}`;
      if (vistos.has(key)) {
        return { ...f, estado: 'DUPLICADO' as const, detalle: 'Repetido en el archivo' };
      }
      vistos.add(key);
      return { ...f, estado: 'LISTO' as const, detalle: 'OK' };
    });
    this.filas.set(actualizadas);
  }

  public confirmarImportacion(): void {
    const listos: BonificacionEstudianteInput[] = this.filas()
      .filter(f => f.estado === 'LISTO')
      .map(f => ({
        codigoEstudiante: f.codigoEstudiante,
        materiaCodigo: f.materiaCodigo,
        grupo: f.grupo,
        nombreEstudiante: f.nombreEstudiante || undefined,
        observacion: f.verificacion || undefined
      }));

    if (listos.length === 0) return;

    this.guardando.set(true);
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    this.syncService.importarLoteBonificaciones({
      sedeCodigo: this.sedeCodigo,
      carreraCodigo: this.carreraCodigo,
      tipoParcial: this.tipoParcial(),
      motivo: this.motivo().trim(),
      puntosPonderados: this.puntosPonderados(),
      porcentajePonderacionExamen: this.porcentajeExamen(),
      nombreArchivo: this.nombreArchivo() || undefined,
      estudiantes: listos
    }).subscribe({
      next: lote => {
        this.guardando.set(false);
        this.exitoMensaje.set(`Lote #${lote.id} guardado: ${lote.totalEstudiantes} estudiante(s) con +${lote.puntosPonderados} pts ponderados (+${lote.equivalenciaSobre100} sobre 100).`);
        this.filas.set([]);
        this.nombreArchivo.set('');
        this.motivo.set('');
        this.cargarLotes();
        this.changed.emit();
      },
      error: err => {
        this.guardando.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudo guardar el lote de bonificaciones.');
      }
    });
  }

  public verEstudiantesLote(lote: LoteBonificacion): void {
    this.loteSeleccionado.set(lote);
    this.grupoFiltroDetalle.set('TODOS');
    this.busquedaDetalle.set('');
    this.detalleEstudiantes.set([]);
    this.cargandoDetalle.set(true);
    this.errorMensaje.set(null);
    this.syncService.listarEstudiantesLoteBonificaciones(lote.id).subscribe({
      next: data => {
        this.detalleEstudiantes.set(data || []);
        this.cargandoDetalle.set(false);
      },
      error: err => {
        this.cargandoDetalle.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudo cargar el detalle de estudiantes del lote.');
      }
    });
  }

  public cerrarDetalleLote(): void {
    this.loteSeleccionado.set(null);
    this.detalleEstudiantes.set([]);
    this.grupoFiltroDetalle.set('TODOS');
    this.busquedaDetalle.set('');
  }

  public anularLote(lote: LoteBonificacion): void {
    if (!confirm(`¿Anular el lote "${lote.motivo}" (+${lote.puntosPonderados} pts · ${lote.totalEstudiantes} estudiantes)?`)) {
      return;
    }
    this.guardando.set(true);
    this.errorMensaje.set(null);
    this.syncService.anularLoteBonificaciones(lote.id).subscribe({
      next: () => {
        this.guardando.set(false);
        this.exitoMensaje.set(`Lote "${lote.motivo}" anulado. Ya no se sumará en la sincronización al SEA.`);
        this.cargarLotes();
        this.changed.emit();
      },
      error: err => {
        this.guardando.set(false);
        this.errorMensaje.set(err?.error?.message || 'No se pudo anular el lote.');
      }
    });
  }

  public cerrar(): void {
    this.cerrarDetalleLote();
    this.closed.emit();
  }

  public formatearFecha(iso?: string): string {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
  }

  private normalizarTexto(texto: string): string {
    return (texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  private esCeldaTextoRojo(cell: XLSX.CellObject | undefined): boolean {
    const rgb = String(cell?.s?.font?.color?.rgb || '').toUpperCase().replace(/^FF/, '');
    if (rgb.length !== 6) return false;
    const r = parseInt(rgb.slice(0, 2), 16);
    const g = parseInt(rgb.slice(2, 4), 16);
    const b = parseInt(rgb.slice(4, 6), 16);
    return r >= 130 && g <= 90 && b <= 90;
  }
}
