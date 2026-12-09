import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import * as XLSX from 'xlsx';
import { EvaluacionesStorageService } from '../../core/services/evaluaciones-storage.service';
import { ConfiguracionEvaluaciones, ConfiguracionEvaluacionesService, ConfiguracionVerificacion, VicerrectorEdicionRol } from '../../core/services/configuracion-evaluaciones.service';
import { UsuariosSistemaComponent } from '../usuarios-sistema/usuarios-sistema.component';
import { UnitepcGatewayService } from '../../core/services/unitepc-gateway.service';
import { CampusCarrerasService } from '../../core/services/campus-carreras.service';
import { BranchOffice, Campus, Career } from '../../core/models/unitepc-gateway.models';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { SolicitudModificacionService } from '../../core/services/solicitud-modificacion.service';
import { SolicitudModificacionResponse } from '../../core/models/solicitud-modificacion.models';
import { AuthService } from '../../core/services/auth.service';
import { EvaluacionDocenteService } from '../../core/services/evaluacion-docente.service';
import { FirmanteConfiguracion } from '../../core/models/evaluacion-docente.models';

export interface CampusItem {
  id: number;
  nombre: string;
  sede: string;
  sedeCodigo?: string;
  campusCodigo?: string;
  campusId?: string;
  direccion: string;
  correos: string[];
  carrerasCount: number;
  activo: boolean;
}

interface CampusCatalogoItem {
  key: string;
  campus: Campus;
  sede: BranchOffice;
}

export interface CarreraCampusItem {
  id: number;
  campus: string;
  sede?: string;
  sedeCodigo?: string;
  campusCodigo?: string;
  carreras: { id: number; nombre: string }[];
}

export interface UsuarioEvaluadorItem {
  id: number;
  nombre: string;
  email: string;
  campus: string[];
  carreras: string[];
  activo: boolean;
}

export interface ParcialConfig {
  nombre: string;
  totalPreguntas: number;
  distribucion: { facil: number; medio: number; dificil: number };
  bancoTotal: number;
  bancoDistribucion: { facil: number; medio: number; dificil: number };
  bancoGrupos: { g1: number; g2: number; g3: number };
  cuotaHabilitacion: number;
}

@Component({
  selector: 'sea-administracion-evaluaciones',
  standalone: true,
  imports: [CommonModule, FormsModule, UsuariosSistemaComponent],
  template: `
    <div class="space-y-6">
      
      <!-- Cabecera Oficial de Administración de Evaluaciones -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2.5">
            <div class="h-9 w-9 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center">
              <i [class]="esSoloVicerrector() ? 'pi pi-check-circle text-lg' : 'pi pi-cog text-lg'"></i>
            </div>
            <div>
              <h2 class="text-2xl font-black tracking-tight text-foreground">
                {{ esSoloVicerrector() ? 'Aprobación de Modificaciones de Examen' : 'Administración de Evaluaciones' }}
              </h2>
            </div>
          </div>
          <p class="text-xs text-muted-foreground mt-1">
            {{ esSoloVicerrector() ? 'Bandeja de solicitudes de cambio de fecha, horario o modalidad emitidas por Directores de Carrera.' : 'Gestión de campus, carreras, usuarios y configuración de exámenes a nivel nacional.' }}
          </p>
        </div>
      </div>

      <!-- Card Principal con Pestañas de Navegación -->
      <div class="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        
        <!-- Pestañas Horizontales Oficiales -->
        @if (!esSoloVicerrector()) {
          <div class="flex items-center border-b border-border bg-muted/20 px-6 pt-3 gap-2 overflow-x-auto">
            <button 
              (click)="tabActual.set('campus')"
              [class]="tabActual() === 'campus' ? 'border-purple-700 text-purple-800 bg-card font-black shadow-xs' : 'border-transparent text-muted-foreground hover:text-foreground font-bold'"
              class="px-4 py-2.5 border-b-2 text-xs flex items-center gap-2 rounded-t-xl transition-all cursor-pointer">
              <i class="pi pi-building text-xs"></i>
              <span>Campus por Sede</span>
            </button>

            <button 
              (click)="tabActual.set('carreras')"
              [class]="tabActual() === 'carreras' ? 'border-purple-700 text-purple-800 bg-card font-black shadow-xs' : 'border-transparent text-muted-foreground hover:text-foreground font-bold'"
              class="px-4 py-2.5 border-b-2 text-xs flex items-center gap-2 rounded-t-xl transition-all cursor-pointer">
              <i class="pi pi-graduation-cap text-xs"></i>
              <span>Carreras por Campus</span>
            </button>

            <button 
              (click)="tabActual.set('usuarios')"
              [class]="tabActual() === 'usuarios' ? 'border-purple-700 text-purple-800 bg-card font-black shadow-xs' : 'border-transparent text-muted-foreground hover:text-foreground font-bold'"
              class="px-4 py-2.5 border-b-2 text-xs flex items-center gap-2 rounded-t-xl transition-all cursor-pointer">
              <i class="pi pi-users text-xs"></i>
              <span>Usuarios y accesos</span>
            </button>

            <button 
              (click)="tabActual.set('configuracion')"
              [class]="tabActual() === 'configuracion' ? 'border-purple-700 text-purple-800 bg-card font-black shadow-xs' : 'border-transparent text-muted-foreground hover:text-foreground font-bold'"
              class="px-4 py-2.5 border-b-2 text-xs flex items-center gap-2 rounded-t-xl transition-all cursor-pointer">
              <i class="pi pi-sliders-h text-xs"></i>
              <span>Configuración de Exámenes</span>
            </button>

            <button 
              (click)="tabActual.set('tiempos')"
              [class]="tabActual() === 'tiempos' ? 'border-purple-700 text-purple-800 bg-card font-black shadow-xs' : 'border-transparent text-muted-foreground hover:text-foreground font-bold'"
              class="px-4 py-2.5 border-b-2 text-xs flex items-center gap-2 rounded-t-xl transition-all cursor-pointer">
              <i class="pi pi-clock text-xs"></i>
              <span>Configuración de Tiempos</span>
            </button>
          </div>
        }

        <div class="p-6">
          
          <!-- ============================================================ -->
          <!-- TAB 1: CAMPUS POR SEDE -->
          <!-- ============================================================ -->
          @if (tabActual() === 'campus') {
            <div class="space-y-5 animate-fade-in">
              
              <!-- Sub-Cabecera de Tab -->
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 class="text-base font-black text-foreground">Campus por Sede</h3>
                  <p class="text-xs text-muted-foreground">Administra los campus asociados a cada sede universitaria.</p>
                </div>

                <span class="text-[10px] font-bold text-muted-foreground">Catálogo institucional SEA</span>
              </div>

              <!-- Filtro por Sede -->
              <div class="max-w-xs">
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Filtrar por Sede</label>
                <select 
                  [(ngModel)]="filtroSedeCampus"
                  class="w-full bg-muted/60 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="Todos">Todas las Sedes</option>
                  @for (sede of sedesCatalogo; track sede.branchOfficeId) {
                    <option [value]="sede.name">{{ sede.name }} ({{ sede.code }})</option>
                  }
                </select>
              </div>

              @if (cargandoCatalogo()) {
                <div class="message info"><i class="pi pi-spin pi-spinner"></i><span>Cargando sedes y campus oficiales desde SEA...</span></div>
              } @else if (errorCatalogo()) {
                <div class="message error"><i class="pi pi-exclamation-circle"></i><span>{{ errorCatalogo() }}</span></div>
              }

              <!-- Tabla de Campus -->
              <div class="border border-border rounded-xl overflow-hidden shadow-2xs">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="bg-muted/40 border-b border-border text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                      <th class="p-3.5">Campus</th>
                      <th class="p-3.5">Sede</th>
                      <th class="p-3.5">Dirección</th>
                      <th class="p-3.5">Correos de Evaluaciones</th>
                      <th class="p-3.5 text-center">Carreras</th>
                      <th class="p-3.5 text-center">Estado</th>
                      <th class="p-3.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    @for (camp of campusFiltrados(); track camp.id) {
                      <tr class="hover:bg-muted/20 transition-colors">
                        <!-- Campus -->
                        <td class="p-3.5 font-black text-foreground uppercase tracking-tight">
                          {{ camp.nombre }}
                        </td>

                        <!-- Sede -->
                        <td class="p-3.5">
                          <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                            <i class="pi pi-building text-[9px]"></i> {{ camp.sede }}
                          </span>
                        </td>

                        <!-- Dirección -->
                        <td class="p-3.5 text-muted-foreground">
                          {{ camp.direccion || 'Campus Universitario' }}
                        </td>

                        <!-- Correos de Evaluaciones Registrados -->
                        <td class="p-3.5">
                          <div class="flex flex-wrap gap-1.5 max-w-xs">
                            @for (email of camp.correos; track $index) {
                              <span class="bg-purple-50 text-purple-900 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded-md inline-flex items-center gap-1 font-mono shadow-2xs">
                                <i class="pi pi-envelope text-[9px] text-purple-600"></i>
                                <span>{{ email }}</span>
                              </span>
                            }
                            @if (!camp.correos || camp.correos.length === 0) {
                              <span class="text-muted-foreground text-[10px] italic">Sin correos asignados</span>
                            }
                          </div>
                        </td>

                        <!-- Carreras Conteo -->
                        <td class="p-3.5 text-center font-mono font-bold text-foreground">
                          {{ camp.carrerasCount }}
                        </td>

                        <!-- Estado -->
                        <td class="p-3.5 text-center">
                          <span [class]="camp.activo ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'" class="text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase">
                            {{ camp.activo ? 'Activo' : 'Inactivo' }}
                          </span>
                        </td>

                        <!-- Acciones -->
                        <td class="p-3.5 text-right">
                          <div class="inline-flex items-center gap-1.5">
                            <button 
                              (click)="abrirModalCampus(camp)"
                              title="Editar Campus y Correos"
                              class="text-amber-600 hover:bg-amber-50 p-1.5 rounded-lg transition-colors cursor-pointer">
                              <i class="pi pi-pencil text-xs"></i>
                            </button>
                            <button 
                              (click)="toggleCampus(camp)"
                              [title]="camp.activo ? 'Desactivar Campus' : 'Activar Campus'"
                              [class]="camp.activo ? 'text-teal-600 hover:bg-teal-50' : 'text-slate-400 hover:bg-slate-100'"
                              class="p-1.5 rounded-lg transition-colors cursor-pointer">
                              <i [class]="camp.activo ? 'pi pi-toggle-on text-base' : 'pi pi-toggle-off text-base'"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

            </div>
          }

          <!-- ============================================================ -->
          <!-- TAB 2: CARRERAS POR CAMPUS -->
          <!-- ============================================================ -->
          @if (tabActual() === 'carreras') {
            <div class="space-y-5 animate-fade-in">
              
              <!-- Sub-Cabecera -->
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 class="text-base font-black text-foreground">Carreras por Campus</h3>
                  <p class="text-xs text-muted-foreground">Asigna las carreras que se gestionan en cada campus.</p>
                </div>

                <div class="flex flex-wrap gap-2">
                  <button (click)="descargarPlantillaCarrerasCampus()" class="border border-border bg-card hover:border-purple-500 text-foreground font-bold text-xs px-3 py-2.5 rounded-xl flex items-center gap-2 transition-colors">
                    <i class="pi pi-download"></i><span>Plantilla</span>
                  </button>
                  <label class="border border-emerald-500 bg-card hover:bg-emerald-50 text-emerald-700 font-bold text-xs px-3 py-2.5 rounded-xl flex items-center gap-2 transition-colors cursor-pointer">
                    <i class="pi pi-upload"></i><span>Importar lote</span>
                    <input type="file" accept=".xlsx,.xls" class="hidden" (change)="importarCarrerasCampus($event)">
                  </label>
                  <button (click)="abrirModalAsignarCarrera()" class="bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-xs transition-colors">
                    <i class="pi pi-plus"></i><span>Asignar Carrera</span>
                  </button>
                </div>
              </div>

              <!-- Filtro por Campus -->
              <div class="max-w-xs">
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Filtrar por Campus</label>
                <select 
                  [(ngModel)]="filtroCampusCarreras"
                  class="w-full bg-muted/60 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="Todos">Todos los Campus</option>
                  @for (c of listaCampus; track c.id) {
                    <option [value]="c.nombre">{{ c.nombre }} · {{ c.sede }}</option>
                  }
                </select>
              </div>

              <p class="text-[10px] text-muted-foreground">Las carreras disponibles para asignar se obtienen de la sede oficial a la que pertenece el campus.</p>

              <!-- Tabla de Carreras por Campus -->
              <div class="border border-border rounded-xl overflow-hidden shadow-2xs">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="bg-muted/40 border-b border-border text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                      <th class="p-3.5 w-48">Campus</th>
                      <th class="p-3.5">Carreras Asignadas</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    @for (row of carrerasPorCampusFiltradas(); track row.id) {
                      <tr class="hover:bg-muted/20 transition-colors">
                        
                        <!-- Campus Badge -->
                        <td class="p-3.5 align-top">
                          <span class="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black px-2.5 py-1 rounded-lg inline-flex items-center gap-1 shadow-2xs">
                            <i class="pi pi-building text-[9px]"></i> {{ row.campus }}
                          </span>
                        </td>

                        <!-- Lista de Carreras Chips con Botones de Edición y Eliminar -->
                        <td class="p-3.5">
                          <div class="flex flex-wrap items-center gap-1.5">
                            @for (carr of row.carreras; track carr.id) {
                              <span class="bg-indigo-50 text-indigo-900 border border-indigo-200 text-[10px] font-black px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 shadow-2xs">
                                <span>{{ carr.nombre }}</span>
                                <button (click)="editarCarreraCampus(row, carr)" title="Editar" class="text-amber-600 hover:text-amber-800">
                                  <i class="pi pi-pencil text-[9px]"></i>
                                </button>
                                <button (click)="quitarCarreraCampus(row, carr)" title="Quitar Carrera" class="text-rose-600 hover:text-rose-800">
                                  <i class="pi pi-times text-[9px]"></i>
                                </button>
                              </span>
                            }
                          </div>
                        </td>

                      </tr>
                    }
                  </tbody>
                </table>
              </div>

            </div>
          }

          <!-- ============================================================ -->
          <!-- TAB 3: USUARIOS EVALUADORES -->
          <!-- ============================================================ -->
          @if (tabActual() === 'usuarios') {
            <div class="animate-fade-in">
              <sea-usuarios-sistema [contexto]="'EVALUACIONES'"></sea-usuarios-sistema>
            </div>
          }

          <!-- ============================================================ -->
          <!-- TAB 4: CONFIGURACIÓN DE EXÁMENES -->
          <!-- ============================================================ -->
          @if (tabActual() === 'configuracion') {
            <div class="space-y-6 animate-fade-in">
              
              @if (!esSoloVicerrector()) {
              <!-- Sub-Cabecera de Configuración -->
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 class="text-base font-black text-foreground">Configuración de Exámenes</h3>
                  <p class="text-xs text-muted-foreground">Define los parámetros globales, por sede y por carrera.</p>
                </div>

                <button 
                  (click)="guardarConfiguracion()"
                  [disabled]="guardandoConfiguracion()"
                  class="bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs px-5 py-2.5 rounded-xl flex items-center gap-2 shadow-xs transition-colors disabled:opacity-60 disabled:cursor-wait">
                  <i [class]="guardandoConfiguracion() ? 'pi pi-spin pi-spinner' : 'pi pi-save'"></i>
                  <span>{{ guardandoConfiguracion() ? 'Guardando...' : 'Guardar Configuración' }}</span>
                </button>
              </div>

              <!-- Parámetros vigentes para la generación oficial -->
              <div class="bg-card border border-border rounded-xl p-4 shadow-xs space-y-3">
                <div class="flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-palette text-purple-700"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Motor de generación · Parámetros de diagramación</h4>
                      <p class="text-[10px] text-muted-foreground">Valores por defecto aplicados por el worker a los nuevos exámenes.</p>
                    </div>
                  </div>
                  <span class="bg-purple-50 text-purple-700 border border-purple-200 rounded-full px-2.5 py-1 text-[10px] font-mono font-black">30 Preguntas (7 Fáciles, 16 Medias, 7 Difíciles)</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Formato hoja</label>
                    <select [(ngModel)]="typstFormatoHoja" class="w-full bg-muted border border-border rounded-lg px-2.5 py-2 text-xs font-bold">
                      <option>Oficio (Folio UNITEPC)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Tipo de letra (fuente)</label>
                    <select [(ngModel)]="typstFuente" class="w-full bg-muted border border-border rounded-lg px-2.5 py-2 text-xs font-bold">
                      <option>Times New Roman</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Tamaño de letra</label>
                    <select [(ngModel)]="typstTamanoFuente" class="w-full bg-muted border border-border rounded-lg px-2.5 py-2 text-xs font-bold">
                      <option [ngValue]="11">11.0 pt (Grande)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Espaciado (leading)</label>
                    <select [(ngModel)]="typstLeading" class="w-full bg-muted border border-border rounded-lg px-2.5 py-2 text-xs font-bold">
                      <option>0.8em (línea) · 1.2em (pregunta)</option>
                    </select>
                  </div>
                </div>
                <div class="flex items-center gap-2 text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <i class="pi pi-info-circle"></i>
                  <span>La hoja de respuestas institucional se entrega por separado; no se genera cartilla dentro del cuadernillo.</span>
                </div>
              </div>

              <!-- Selector de Nivel de Configuración -->
              <div class="bg-muted/40 border border-border rounded-xl p-5 space-y-3 shadow-2xs">
                <div class="flex items-center gap-1.5 text-xs font-black text-foreground uppercase tracking-wider">
                  <i class="pi pi-sliders-h text-primary"></i>
                  <span>Nivel de Configuración</span>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <button 
                    (click)="nivelConfig.set('nacional')"
                    [class]="nivelConfig() === 'nacional' ? 'bg-purple-700 text-white font-black shadow-xs' : 'bg-card text-muted-foreground hover:text-foreground font-bold border border-border'"
                    class="px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-all">
                    <i class="pi pi-globe"></i>
                    <span>Nacional</span>
                  </button>

                  <button 
                    (click)="nivelConfig.set('sede')"
                    [class]="nivelConfig() === 'sede' ? 'bg-purple-700 text-white font-black shadow-xs' : 'bg-card text-muted-foreground hover:text-foreground font-bold border border-border'"
                    class="px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-all">
                    <i class="pi pi-building"></i>
                    <span>Por Sede</span>
                  </button>

                  <button 
                    (click)="nivelConfig.set('carrera')"
                    [class]="nivelConfig() === 'carrera' ? 'bg-purple-700 text-white font-black shadow-xs' : 'bg-card text-muted-foreground hover:text-foreground font-bold border border-border'"
                    class="px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-all">
                    <i class="pi pi-graduation-cap"></i>
                    <span>Por Carrera</span>
                  </button>
                </div>

                <!-- Selectores Dinámicos según Nivel -->
                @if (nivelConfig() === 'sede') {
                  <div class="pt-2 max-w-xs animate-fade-in">
                    <label class="block text-[10px] font-bold text-muted-foreground mb-1">Seleccionar Sede</label>
                    <select [(ngModel)]="configSede" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-bold">
                      <option value="Cochabamba">Cochabamba</option>
                      <option value="La Paz">La Paz</option>
                      <option value="Santa Cruz">Santa Cruz</option>
                      <option value="El Alto">El Alto</option>
                    </select>
                  </div>
                }

                @if (nivelConfig() === 'carrera') {
                  <div class="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl animate-fade-in">
                    <div>
                      <label class="block text-[10px] font-bold text-muted-foreground mb-1">Sede</label>
                      <select [(ngModel)]="configSede" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-bold">
                        <option value="Cochabamba">Cochabamba</option>
                        <option value="La Paz">La Paz</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-[10px] font-bold text-muted-foreground mb-1">Carrera</label>
                      <select [(ngModel)]="configCarrera" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-bold">
                        <option value="Ingeniería de Sistemas">Licenciatura en Ingeniería de Sistemas</option>
                        <option value="Medicina">Licenciatura en Medicina</option>
                      </select>
                    </div>
                  </div>
                }
              </div>

              <!-- Parámetro de Variantes por Estudiantes -->
              <div class="bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-xl p-5 shadow-xs space-y-3">
                <div class="flex items-center justify-between border-b border-purple-200 pb-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-users text-purple-700 font-bold"></i>
                    <h4 class="text-xs font-black uppercase tracking-wider text-purple-950 dark:text-purple-200">
                      Algoritmo de Cálculo Dinámico de Variantes por Nómina
                    </h4>
                  </div>
                  <span class="bg-purple-200 text-purple-900 font-mono text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase">
                    Fórmula Dinámica UNITEPC
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">
                      Ratio: Cantidad de Estudiantes por Variante
                    </label>
                    <div class="flex items-center gap-2">
                      <input 
                        type="number" 
                        [(ngModel)]="ratioEstudiantesPorVariante" 
                        min="1" 
                        max="30"
                        step="1"
                        required
                        (blur)="normalizarRatioConfiguracion()"
                        class="w-24 bg-card border border-border rounded-xl px-3 py-1.5 text-xs font-mono font-bold">
                      <span class="text-xs font-bold text-foreground">estudiantes / variante</span>
                    </div>
                    <p class="text-[10px] text-muted-foreground mt-1">
                      La generación calcula ceil(nómina / ratio) y crea las variantes necesarias (A, B, C...; luego AA, AB...).
                    </p>
                  </div>

                  <div class="p-3 bg-card border border-purple-200/80 rounded-xl space-y-1">
                    <span class="text-[10px] font-bold text-purple-700 block uppercase">Simulación en Vivo:</span>
                    <p class="text-[11px] text-muted-foreground leading-snug">
                      Para un grupo con <strong>12 estudiantes</strong> y ratio <strong>{{ ratioEstudiantesPorVariante }}</strong>:
                      <br>
                      Variantes = ceil(12 / {{ ratioEstudiantesPorVariante }}) =
                      <strong class="text-purple-700 font-mono text-xs ml-1">
                        {{ Math.min(Math.ceil(12 / (ratioEstudiantesPorVariante || 1)), 702) }} Variantes
                      </strong>
                    </p>
                  </div>
                </div>
              </div>

              <!-- Examen en Curso Institucional (Periodos Activos Habilitados) -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 gap-2">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-calendar-check text-purple-700 text-base"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Examen en Curso Institucional</h4>
                      <p class="text-[10px] text-muted-foreground">Define los periodos evaluativos oficiales habilitados para todo el sistema institucional.</p>
                    </div>
                  </div>
                  <div class="flex items-center gap-1.5 flex-wrap">
                    @for (ex of examenesEnCursoSeleccionados(); track ex) {
                      <span class="bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-700 rounded-full px-2.5 py-0.5 text-[10px] font-mono font-black uppercase">
                        {{ ex }}
                      </span>
                    }
                    <span class="text-[10px] font-bold text-muted-foreground">({{ examenesEnCursoSeleccionados().length }} activo{{ examenesEnCursoSeleccionados().length > 1 ? 's' : '' }})</span>
                  </div>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div class="flex items-center justify-between mb-2">
                      <label class="block text-[10px] font-extrabold uppercase text-muted-foreground">
                        Periodos Evaluativos Habilitados (Selección múltiple)
                      </label>
                      <span class="text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                        Clic para activar o desactivar
                      </span>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      @for (op of opcionesExamenEnCurso; track op.valor) {
                        <button 
                          type="button" 
                          (click)="toggleExamenEnCurso(op.valor)"
                          [class]="esExamenSeleccionado(op.valor)
                            ? 'bg-purple-50/90 dark:bg-purple-950/40 border-purple-400 dark:border-purple-600 shadow-xs'
                            : 'bg-card border-border hover:bg-muted/40 opacity-70 hover:opacity-100'"
                          class="p-2.5 border rounded-xl flex items-center justify-between text-left transition-all cursor-pointer">
                          <div class="flex items-center gap-2.5">
                            <div [class]="esExamenSeleccionado(op.valor) ? 'bg-purple-600 text-white border-purple-600' : 'border border-border bg-muted/40 text-transparent'"
                              class="w-5 h-5 rounded-md border flex items-center justify-center text-xs transition-colors shrink-0">
                              <i class="pi pi-check text-[10px]"></i>
                            </div>
                            <div>
                              <div class="text-xs font-bold text-foreground leading-tight">{{ op.etiqueta }}</div>
                              <div class="text-[10px] text-muted-foreground font-mono">{{ op.valor }}</div>
                            </div>
                          </div>
                          <span [class]="esExamenSeleccionado(op.valor)
                            ? 'bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                            : 'bg-muted text-muted-foreground border-border'"
                            class="text-[9px] font-extrabold px-2 py-0.5 rounded-full border uppercase shrink-0">
                            {{ esExamenSeleccionado(op.valor) ? 'Habilitado' : 'Inactivo' }}
                          </span>
                        </button>
                      }
                    </div>
                    <p class="text-[10px] text-muted-foreground mt-2">
                      Podés seleccionar uno o varios exámenes simultáneamente. Los exámenes activos permitirán el registro y validación de bancos de preguntas, roles y entrega de notas.
                    </p>
                  </div>

                  <div class="p-4 bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-xl space-y-2 flex flex-col justify-center">
                    <div class="flex items-center gap-2">
                      <i class="pi pi-info-circle text-purple-700 dark:text-purple-300 text-sm"></i>
                      <span class="text-[11px] font-black text-purple-700 dark:text-purple-300 uppercase">Periodos Vigentes en el Sistema:</span>
                    </div>
                    <p class="text-xs text-foreground font-medium leading-relaxed">
                      Actualmente activos: <strong class="text-purple-700 dark:text-purple-300">{{ textoExamenesHabilitados() }}</strong>.
                    </p>
                    <p class="text-[11px] text-muted-foreground leading-snug">
                      Al mantener múltiples periodos habilitados, los docentes y directores de carrera podrán gestionar reactivos y cronogramas de cualquiera de ellos sin bloqueos institucionales.
                    </p>
                  </div>
                </div>
              </div>

              <!-- Permisos de Directores de Carrera (Registro Manual y Edición de Roles) -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-3">
                <div class="flex items-center justify-between border-b border-border pb-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-user-edit text-purple-600"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Permisos de Directores de Carrera en Rol de Exámenes</h4>
                      <p class="text-[10px] text-muted-foreground">Control de visibilidad y acceso para el registro manual y la edición de exámenes en el calendario académico.</p>
                    </div>
                  </div>
                  <span [class]="permitirDirectorEdicionRoles ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'" class="border rounded-full px-3 py-1 text-[10px] font-mono font-black uppercase">
                    {{ permitirDirectorEdicionRoles ? 'HABILITADO' : 'OCULTO / BLOQUEADO' }}
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div class="flex flex-col justify-center space-y-2">
                    <label class="flex items-center gap-3 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        [(ngModel)]="permitirDirectorEdicionRoles"
                        class="w-4 h-4 text-purple-600 rounded border-border focus:ring-purple-500 cursor-pointer">
                      <span class="text-xs font-bold text-foreground">
                        Permitir a Directores de Carrera el registro manual y la edición de roles de examen
                      </span>
                    </label>
                    <p class="text-[10px] text-muted-foreground">
                      Si está marcado, los Directores de Carrera verán el botón de "Añadir Examen al Rol" y los botones de edición/reprogramación. Si se desmarca, estos botones quedarán completamente ocultos para ellos.
                    </p>
                  </div>

                  <div class="p-3 bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-xl space-y-1">
                    <span class="text-[10px] font-bold text-purple-700 dark:text-purple-300 block uppercase">Efecto en la Interfaz del Director:</span>
                    <p class="text-[11px] text-muted-foreground leading-snug">
                      • <strong>Marcado:</strong> El Director puede crear exámenes manualmente y editar horarios/fechas dentro de los plazos reglamentarios.<br>
                      • <strong>Desmarcado:</strong> Se ocultan el botón <em>"Añadir Examen al Rol"</em> y el botón de edición <em>(lápiz)</em> en la tabla de exámenes.
                    </p>
                  </div>
                </div>
              </div>

              <!-- Permisos de Directores de Carrera para Programación de 2da Instancia -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-3">
                <div class="flex items-center justify-between border-b border-border pb-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-calendar-plus text-rose-600"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Permisos de Directores de Carrera para 2da Instancia</h4>
                      <p class="text-[10px] text-muted-foreground">Control de visibilidad y acceso para que Directores de Carrera programen exámenes de 2da Instancia (manual o por lote).</p>
                    </div>
                  </div>
                  <span [class]="permitirDirectorSegundaInstancia ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'" class="border rounded-full px-3 py-1 text-[10px] font-mono font-black uppercase">
                    {{ permitirDirectorSegundaInstancia ? 'HABILITADO' : 'OCULTO / BLOQUEADO' }}
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div class="flex flex-col justify-center space-y-2">
                    <label class="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        [(ngModel)]="permitirDirectorSegundaInstancia"
                        class="w-4 h-4 text-rose-600 rounded border-border focus:ring-rose-500 cursor-pointer">
                      <span class="text-xs font-bold text-foreground">
                        Permitir a Directores de Carrera programar 2das Instancias
                      </span>
                    </label>
                    <p class="text-[10px] text-muted-foreground">
                      Si está marcado, los Directores de Carrera verán el botón <strong>"Subir 2da Instancia"</strong> y la opción <strong>2da Instancia</strong> al registrar exámenes en Rol de Exámenes.
                    </p>
                  </div>

                  <div class="p-3 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl space-y-1">
                    <span class="text-[10px] font-bold text-rose-700 dark:text-rose-300 block uppercase">Efecto en la Interfaz del Director:</span>
                    <p class="text-[11px] text-muted-foreground leading-snug">
                      • <strong>Marcado:</strong> El Director puede programar 2das Instancias por lote (Excel) o de forma manual.<br>
                      • <strong>Desmarcado:</strong> Se ocultan el botón <em>"Subir 2da Instancia"</em> y la opción <em>2da Instancia</em> en su modal de creación.
                    </p>
                  </div>
                </div>
              </div>

              <!-- Autorización de Edición de Rol de Exámenes para Vicerrectores -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 gap-2">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-shield text-indigo-600 text-base"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Autorización de Edición y Aprobación de Exámenes para Vicerrectorado</h4>
                      <p class="text-[10px] text-muted-foreground">Define qué vicerrectores pueden modificar el Rol de Exámenes directamente y quiénes están facultados para aprobar o rechazar solicitudes de cambio emitidas por Directores.</p>
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-full px-2.5 py-1 text-[10px] font-mono font-bold">
                      {{ totalVicerrectoresHabilitados() }} / {{ vicerrectores().length }} Edición
                    </span>
                    <span class="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-full px-2.5 py-1 text-[10px] font-mono font-bold">
                      {{ totalVicerrectoresAprobacion() }} / {{ vicerrectores().length }} Aprobación
                    </span>
                    <button 
                      (click)="cargarVicerrectoresEdicion()" 
                      [disabled]="cargandoVicerrectores()"
                      class="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      title="Refrescar lista de vicerrectores">
                      <i class="pi pi-refresh text-xs" [class.pi-spin]="cargandoVicerrectores()"></i>
                    </button>
                  </div>
                </div>

                @if (cargandoVicerrectores()) {
                  <div class="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                    <i class="pi pi-spin pi-spinner text-purple-600"></i>
                    <span>Cargando vicerrectores institucionales...</span>
                  </div>
                } @else if (vicerrectores().length === 0) {
                  <div class="py-6 text-center text-xs text-muted-foreground">
                    No se encontraron usuarios con rol Vicerrector registrados en el sistema.
                  </div>
                } @else {
                  <div class="overflow-x-auto border border-border rounded-xl">
                    <table class="w-full text-left text-xs">
                      <thead class="bg-muted/40 text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b border-border">
                        <tr>
                          <th class="py-2.5 px-4">Vicerrector</th>
                          <th class="py-2.5 px-4">C.I. / Usuario</th>
                          <th class="py-2.5 px-4">Sedes Asignadas</th>
                          <th class="py-2.5 px-3 text-center">Edición Directa</th>
                          <th class="py-2.5 px-3 text-center">Aprobar Solicitudes</th>
                          <th class="py-2.5 px-3 text-center">Ratificación Docente</th>
                          <th class="py-2.5 px-4 text-right">Acciones de Autorización</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border">
                        @for (vr of vicerrectores(); track vr.id) {
                          <tr class="hover:bg-muted/20 transition-colors">
                            <td class="py-2.5 px-4 font-bold text-foreground">
                              <div class="flex items-center gap-2">
                                <div class="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-black text-[10px] flex items-center justify-center">
                                  {{ inicialesNombre(vr.nombreCompleto) }}
                                </div>
                                <div>
                                  <span class="block leading-tight">{{ vr.nombreCompleto }}</span>
                                </div>
                              </div>
                            </td>
                            <td class="py-2.5 px-4 font-mono text-[11px] text-muted-foreground">
                              {{ vr.ci || vr.usuario }}
                            </td>
                            <td class="py-2.5 px-4">
                              <div class="flex flex-wrap gap-1">
                                @for (sede of vr.sedesAsignadas; track sede) {
                                  <span class="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono font-bold text-foreground border border-border">
                                    {{ sede }}
                                  </span>
                                }
                                @if (vr.sedesAsignadas.length === 0) {
                                  <span class="text-[10px] text-muted-foreground italic">Sin sedes</span>
                                }
                              </div>
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              @if (vr.puedeEditarRolesExamen) {
                                <span class="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-check text-[9px]"></i> Habilitado
                                </span>
                              } @else {
                                <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-lock text-[9px]"></i> Bloqueado
                                </span>
                              }
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              @if (vr.puedeAprobarSolicitudesRol) {
                                <span class="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-check text-[9px]"></i> Autorizado
                                </span>
                              } @else {
                                <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-ban text-[9px]"></i> Inhabilitado
                                </span>
                              }
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              @if (vr.puedeModificarRatificacionDocente) {
                                <span class="inline-flex items-center gap-1 rounded-full bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-check text-[9px]"></i> Autorizado
                                </span>
                              } @else {
                                <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-ban text-[9px]"></i> Inhabilitado
                                </span>
                              }
                            </td>
                            <td class="py-2.5 px-4 text-right">
                              <div class="inline-flex items-center gap-1.5">
                                <button 
                                  (click)="togglePermisoVicerrector(vr)"
                                  [disabled]="actualizandoVicerrectorId() === vr.id"
                                  [class]="vr.puedeEditarRolesExamen ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800'"
                                  class="border font-bold text-[10px] px-2 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-wait"
                                  [title]="vr.puedeEditarRolesExamen ? 'Inhabilitar edición directa de roles' : 'Habilitar edición directa de roles'">
                                  @if (actualizandoVicerrectorId() === vr.id) {
                                    <i class="pi pi-spin pi-spinner text-xs"></i>
                                  } @else {
                                    <i [class]="vr.puedeEditarRolesExamen ? 'pi pi-times' : 'pi pi-pencil'" class="text-[9px]"></i>
                                  }
                                  <span>{{ vr.puedeEditarRolesExamen ? 'Quitar Edición' : 'Dar Edición' }}</span>
                                </button>

                                <button 
                                  (click)="togglePermisoAprobacionVicerrector(vr)"
                                  [disabled]="actualizandoAprobacionVicerrectorId() === vr.id"
                                  [class]="vr.puedeAprobarSolicitudesRol ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'"
                                  class="border font-bold text-[10px] px-2 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-wait"
                                  [title]="vr.puedeAprobarSolicitudesRol ? 'Inhabilitar facultad para aprobar solicitudes de examen' : 'Autorizar facultad para aprobar o rechazar solicitudes de cambio'">
                                  @if (actualizandoAprobacionVicerrectorId() === vr.id) {
                                    <i class="pi pi-spin pi-spinner text-xs"></i>
                                  } @else {
                                    <i [class]="vr.puedeAprobarSolicitudesRol ? 'pi pi-times' : 'pi pi-check-circle'" class="text-[9px]"></i>
                                  }
                                  <span>{{ vr.puedeAprobarSolicitudesRol ? 'Quitar Aprobación' : 'Dar Aprobación' }}</span>
                                </button>

                                <button 
                                  (click)="togglePermisoRatificacionVicerrector(vr)"
                                  [disabled]="actualizandoRatificacionVicerrectorId() === vr.id"
                                  [class]="vr.puedeModificarRatificacionDocente ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' : 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800'"
                                  class="border font-bold text-[10px] px-2 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-wait"
                                  [title]="vr.puedeModificarRatificacionDocente ? 'Inhabilitar facultad para modificar ratificación docente' : 'Autorizar facultad para modificar ratificación docente'">
                                  @if (actualizandoRatificacionVicerrectorId() === vr.id) {
                                    <i class="pi pi-spin pi-spinner text-xs"></i>
                                  } @else {
                                    <i [class]="vr.puedeModificarRatificacionDocente ? 'pi pi-times' : 'pi pi-check-circle'" class="text-[9px]"></i>
                                  }
                                  <span>{{ vr.puedeModificarRatificacionDocente ? 'Quitar Ratificar' : 'Dar Ratificar' }}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>

              <!-- Configuración de Firmantes y Autoridades (Evaluación Docente) -->
              @if (mostrarApartadosDelegadosAdmin) {
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 gap-2">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-id-card text-purple-700 text-base"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Autoridades y Firmantes Oficiales (Evaluación Docente)</h4>
                      <p class="text-[10px] text-muted-foreground">Define con precisión qué autoridades firman en la Ficha Oficial (activa <strong>¿Firma en Ficha? = SÍ FIRMA</strong> solo en las requeridas, ej. Talento Humano y los Vicerrectores designados) y asigna sus títulos oficiales de firma y facultades de observación/ratificación.</p>
                    </div>
                  </div>
                  <button 
                    (click)="cargarFirmantesConfiguracion()" 
                    [disabled]="cargandoFirmantes()"
                    class="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    title="Refrescar lista de firmantes">
                    <i class="pi pi-refresh text-xs" [class.pi-spin]="cargandoFirmantes()"></i>
                  </button>
                </div>

                @if (cargandoFirmantes()) {
                  <div class="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                    <i class="pi pi-spin pi-spinner text-purple-600"></i>
                    <span>Cargando autoridades y firmantes configurados...</span>
                  </div>
                } @else if (firmantesConfiguracion().length === 0) {
                  <div class="py-6 text-center text-xs text-muted-foreground">
                    No se encontraron usuarios con rol Vicerrector o Talento Humano configurados para firmas.
                  </div>
                } @else {
                  <div class="overflow-x-auto border border-border rounded-xl">
                    <table class="w-full text-left text-xs">
                      <thead class="bg-muted/40 text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b border-border">
                        <tr>
                          <th class="py-2.5 px-4">Autoridad / Usuario</th>
                          <th class="py-2.5 px-3">Rol del Sistema</th>
                          <th class="py-2.5 px-4">Título Oficial en Ficha (Firma)</th>
                          <th class="py-2.5 px-3 text-center">¿Firma en Ficha?</th>
                          <th class="py-2.5 px-3 text-center">Orden</th>
                          <th class="py-2.5 px-3 text-center">Puede Observar</th>
                          <th class="py-2.5 px-3 text-center">Puede Ratificar</th>
                          <th class="py-2.5 px-4 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border">
                        @for (f of firmantesConfiguracion(); track f.usuarioId) {
                          <tr class="hover:bg-muted/20 transition-colors">
                            <td class="py-2.5 px-4 font-bold text-foreground">
                              <div class="flex items-center gap-2">
                                <div class="w-7 h-7 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-black text-[10px] flex items-center justify-center">
                                  {{ inicialesNombre(f.nombreCompleto) }}
                                </div>
                                <div>
                                  <span class="block leading-tight font-black">{{ f.nombreCompleto }}</span>
                                  <span class="text-[10px] text-muted-foreground font-mono font-normal">{{ f.usuario }}</span>
                                </div>
                              </div>
                            </td>
                            <td class="py-2.5 px-3">
                              @if (f.esSoloVisual) {
                                <span class="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-black">
                                  <i class="pi pi-eye text-[9px]"></i> Talento Humano (Solo Visual)
                                </span>
                              } @else {
                                <span class="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 px-2 py-0.5 text-[10px] font-bold">
                                  <i class="pi pi-user text-[9px]"></i> {{ f.rolNombre || f.rolCodigo }}
                                </span>
                              }
                            </td>
                            <td class="py-2.5 px-4">
                              <input 
                                type="text" 
                                [(ngModel)]="f.tituloFirma" 
                                placeholder="ej. Dirección Académica"
                                class="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-border bg-card focus:outline-hidden focus:ring-1 focus:ring-purple-600 shadow-2xs" />
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              <button 
                                type="button"
                                (click)="toggleEsFirmante(f)"
                                [class]="f.esFirmante ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-700 hover:bg-purple-200' : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'"
                                class="border font-black text-[10px] px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                                [title]="f.esFirmante ? 'Habilitado: Aparece en la base de firmas de la Ficha Oficial' : 'Inhabilitado: NO aparece en la base de firmas'">
                                <i [class]="f.esFirmante ? 'pi pi-check text-[9px]' : 'pi pi-times text-[9px]'"></i>
                                <span>{{ f.esFirmante ? 'SÍ FIRMA' : 'NO' }}</span>
                              </button>
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              <input 
                                type="number" 
                                [(ngModel)]="f.ordenFirma" 
                                min="1" 
                                max="10" 
                                class="w-14 text-center text-xs font-mono font-bold px-1.5 py-1.5 rounded-lg border border-border bg-card focus:outline-hidden focus:ring-1 focus:ring-purple-600 shadow-2xs" />
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              <button 
                                type="button"
                                (click)="toggleObservarFirmante(f)"
                                [class]="f.puedeObservar ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100' : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'"
                                class="border font-bold text-[10px] px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                                [title]="f.puedeObservar ? 'Habilitado para registrar observaciones por materia' : 'Sin permiso para registrar observaciones'">
                                <i [class]="f.puedeObservar ? 'pi pi-check text-[9px]' : 'pi pi-ban text-[9px]'"></i>
                                <span>{{ f.puedeObservar ? 'Habilitado' : 'No' }}</span>
                              </button>
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              @if (f.esSoloVisual) {
                                <span class="text-[10px] font-bold text-muted-foreground italic">N/A (Solo Visual)</span>
                              } @else {
                                <button 
                                  type="button"
                                  (click)="toggleRatificarFirmante(f)"
                                  [class]="f.puedeModificarRatificacion ? 'bg-teal-50 text-teal-700 border-teal-300 hover:bg-teal-100' : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'"
                                  class="border font-bold text-[10px] px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                                  [title]="f.puedeModificarRatificacion ? 'Habilitado para cambiar ratificación' : 'Sin permiso para cambiar ratificación'">
                                  <i [class]="f.puedeModificarRatificacion ? 'pi pi-check text-[9px]' : 'pi pi-ban text-[9px]'"></i>
                                  <span>{{ f.puedeModificarRatificacion ? 'Habilitado' : 'No' }}</span>
                                </button>
                              }
                            </td>
                            <td class="py-2.5 px-4 text-right">
                              <button 
                                type="button" 
                                (click)="guardarFirmante(f)" 
                                [disabled]="guardandoFirmanteId() === f.usuarioId"
                                class="bg-purple-700 hover:bg-purple-800 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait">
                                @if (guardandoFirmanteId() === f.usuarioId) {
                                  <i class="pi pi-spin pi-spinner text-xs"></i>
                                  <span>Guardando...</span>
                                } @else {
                                  <i class="pi pi-save text-xs"></i>
                                  <span>Guardar</span>
                                }
                              </button>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>
              }
              }

              <!-- Bandeja de Aprobación de Modificaciones de Exámenes (Vicerrectorado) -->
              @if (mostrarApartadosDelegadosAdmin) {
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 gap-2">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-calendar-times text-amber-600 text-base"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Bandeja de Aprobación de Modificaciones de Examen</h4>
                      <p class="text-[10px] text-muted-foreground">Solicitudes de reprogramación de fecha, horario o modalidad emitidas por Directores de Carrera.</p>
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <button 
                      (click)="refrescarBandeja()" 
                      [disabled]="cargandoSolicitudes() || cargandoHistorial()"
                      class="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      [title]="tabBandeja() === 'pendientes' ? 'Refrescar pendientes' : 'Refrescar historial'">
                      <i class="pi pi-refresh text-xs" [class.pi-spin]="cargandoSolicitudes() || cargandoHistorial()"></i>
                    </button>
                  </div>
                </div>

                <!-- Subpestañas: Pendientes vs Historial de Procesados -->
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-2.5">
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      (click)="tabBandeja.set('pendientes')"
                      [class]="tabBandeja() === 'pendientes' 
                        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 font-bold' 
                        : 'text-muted-foreground hover:text-foreground border-transparent hover:bg-muted/30'"
                      class="px-3 py-1.5 rounded-lg text-xs border transition-colors inline-flex items-center gap-1.5 cursor-pointer">
                      <i class="pi pi-clock text-[11px]"></i>
                      <span>Pendientes</span>
                      <span class="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300">
                        {{ solicitudesPendientes().length }}
                      </span>
                    </button>

                    <button
                      type="button"
                      (click)="tabBandeja.set('historial')"
                      [class]="tabBandeja() === 'historial' 
                        ? 'bg-primary/10 text-primary border-primary/30 font-bold' 
                        : 'text-muted-foreground hover:text-foreground border-transparent hover:bg-muted/30'"
                      class="px-3 py-1.5 rounded-lg text-xs border transition-colors inline-flex items-center gap-1.5 cursor-pointer">
                      <i class="pi pi-history text-[11px]"></i>
                      <span>Historial de Procesadas</span>
                      <span class="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-muted text-foreground">
                        {{ solicitudesHistorial().length }}
                      </span>
                    </button>
                  </div>

                  @if (tabBandeja() === 'historial') {
                    <!-- Filtros rápidos para el historial -->
                    <div class="inline-flex items-center bg-muted/40 p-0.5 rounded-lg border border-border text-[11px] self-start sm:self-auto">
                      <button
                        type="button"
                        (click)="filtroEstadoHistorial.set('TODOS')"
                        [class]="filtroEstadoHistorial() === 'TODOS' ? 'bg-background shadow-xs text-foreground font-bold' : 'text-muted-foreground hover:text-foreground'"
                        class="px-2.5 py-1 rounded-md transition-all cursor-pointer">
                        Todas ({{ solicitudesHistorial().length }})
                      </button>
                      <button
                        type="button"
                        (click)="filtroEstadoHistorial.set('APROBADA')"
                        [class]="filtroEstadoHistorial() === 'APROBADA' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-500/30' : 'text-muted-foreground hover:text-emerald-600'"
                        class="px-2.5 py-1 rounded-md transition-all cursor-pointer inline-flex items-center gap-1">
                        <i class="pi pi-check text-[9px]"></i>
                        <span>Aprobadas ({{ totalAprobadasHistorial() }})</span>
                      </button>
                      <button
                        type="button"
                        (click)="filtroEstadoHistorial.set('RECHAZADA')"
                        [class]="filtroEstadoHistorial() === 'RECHAZADA' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 font-bold border border-rose-500/30' : 'text-muted-foreground hover:text-rose-600'"
                        class="px-2.5 py-1 rounded-md transition-all cursor-pointer inline-flex items-center gap-1">
                        <i class="pi pi-times text-[9px]"></i>
                        <span>Rechazadas ({{ totalRechazadasHistorial() }})</span>
                      </button>
                    </div>
                  }
                </div>

                <!-- CONTENIDO: TAB PENDIENTES -->
                @if (tabBandeja() === 'pendientes') {
                  @if (cargandoSolicitudes()) {
                    <div class="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                      <i class="pi pi-spin pi-spinner text-amber-600"></i>
                      <span>Cargando solicitudes de reprogramación...</span>
                    </div>
                  } @else if (solicitudesPendientes().length === 0) {
                    <div class="py-6 text-center text-xs text-muted-foreground bg-muted/10 rounded-xl border border-dashed border-border">
                      <i class="pi pi-check-circle text-emerald-500 text-lg mb-1 block"></i>
                      No hay solicitudes de modificación pendientes en tus sedes asignadas.
                    </div>
                  } @else {
                    <div class="overflow-x-auto border border-border rounded-xl">
                      <table class="w-full text-left text-xs">
                        <thead class="bg-muted/40 text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b border-border">
                          <tr>
                            <th class="py-2.5 px-4">Materia / Carrera</th>
                            <th class="py-2.5 px-4">Solicitante</th>
                            <th class="py-2.5 px-4">Horario Original</th>
                            <th class="py-2.5 px-4">Horario Propuesto</th>
                            <th class="py-2.5 px-4">Motivo Académico</th>
                            <th class="py-2.5 px-4 text-right">Decisión</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-border">
                          @for (sol of solicitudesPendientes(); track sol.id) {
                            <tr class="hover:bg-muted/20 transition-colors">
                              <td class="py-2.5 px-4 font-bold text-foreground">
                                <div>{{ sol.materiaNombre }} <span class="text-xs text-muted-foreground">({{ sol.grupo }})</span></div>
                                <div class="text-[10px] text-muted-foreground font-mono">{{ sol.carreraCodigo }} · Sede {{ sol.sedeCodigo }}</div>
                              </td>
                              <td class="py-2.5 px-4">
                                <div class="font-medium text-foreground">{{ sol.solicitanteNombre }}</div>
                                <div class="text-[10px] text-muted-foreground font-mono">{{ sol.solicitanteRol }}</div>
                              </td>
                              <td class="py-2.5 px-4">
                                <div class="text-foreground font-mono text-[11px]">{{ sol.fechaOriginal }}</div>
                                <div class="text-[10px] text-muted-foreground">{{ sol.horarioOriginal }} · {{ sol.modalidadOriginal }}</div>
                              </td>
                              <td class="py-2.5 px-4 bg-emerald-50/40 dark:bg-emerald-950/20">
                                <div class="text-emerald-700 dark:text-emerald-400 font-mono font-bold text-[11px]">{{ sol.fechaPropuesta }}</div>
                                <div class="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">{{ sol.horarioPropuesto }} · {{ sol.modalidadPropuesta }}</div>
                              </td>
                              <td class="py-2.5 px-4 max-w-[200px]">
                                <p class="text-[11px] text-foreground truncate" [title]="sol.motivo">{{ sol.motivo }}</p>
                              </td>
                              <td class="py-2.5 px-4 text-right">
                                <div class="inline-flex items-center gap-1.5">
                                  <button 
                                    (click)="abrirModalAprobacion(sol)"
                                    [disabled]="procesandoSolicitudId() === sol.id"
                                    class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50">
                                    @if (procesandoSolicitudId() === sol.id) {
                                      <i class="pi pi-spin pi-spinner text-xs"></i>
                                    } @else {
                                      <i class="pi pi-check text-xs"></i>
                                    }
                                    <span>Aprobar</span>
                                  </button>
                                  <button 
                                    (click)="abrirModalRechazo(sol)"
                                    [disabled]="procesandoSolicitudId() === sol.id"
                                    class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50">
                                    <i class="pi pi-times text-xs"></i>
                                    <span>Rechazar</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                }

                <!-- CONTENIDO: TAB HISTORIAL DE PROCESADAS -->
                @if (tabBandeja() === 'historial') {
                  @if (cargandoHistorial()) {
                    <div class="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                      <i class="pi pi-spin pi-spinner text-primary"></i>
                      <span>Cargando historial de solicitudes procesadas...</span>
                    </div>
                  } @else if (solicitudesHistorialFiltradas().length === 0) {
                    <div class="py-8 text-center text-xs text-muted-foreground bg-muted/10 rounded-xl border border-dashed border-border space-y-1">
                      <i class="pi pi-inbox text-muted-foreground/60 text-2xl mb-1 block"></i>
                      <p class="font-bold text-foreground">No hay solicitudes procesadas</p>
                      <p class="text-[11px]">
                        @if (filtroEstadoHistorial() !== 'TODOS') {
                          No se encontraron solicitudes con estado {{ filtroEstadoHistorial() | lowercase }}.
                        } @else {
                          Aún no se han procesado solicitudes de modificación de exámenes en tus sedes asignadas.
                        }
                      </p>
                    </div>
                  } @else {
                    <div class="overflow-x-auto border border-border rounded-xl">
                      <table class="w-full text-left text-xs">
                        <thead class="bg-muted/40 text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b border-border">
                          <tr>
                            <th class="py-2.5 px-4">Materia / Carrera</th>
                            <th class="py-2.5 px-4">Solicitante</th>
                            <th class="py-2.5 px-4">Horario Original</th>
                            <th class="py-2.5 px-4">Horario Propuesto</th>
                            <th class="py-2.5 px-4">Resolución</th>
                            <th class="py-2.5 px-4">Motivo / Obs.</th>
                            <th class="py-2.5 px-4 text-center">Detalle</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-border">
                          @for (sol of solicitudesHistorialFiltradas(); track sol.id) {
                            <tr class="hover:bg-muted/20 transition-colors">
                              <td class="py-2.5 px-4 font-bold text-foreground">
                                <div>{{ sol.materiaNombre }} <span class="text-xs text-muted-foreground">({{ sol.grupo }})</span></div>
                                <div class="text-[10px] text-muted-foreground font-mono">{{ sol.carreraCodigo }} · Sede {{ sol.sedeCodigo }}</div>
                              </td>
                              <td class="py-2.5 px-4">
                                <div class="font-medium text-foreground">{{ sol.solicitanteNombre }}</div>
                                <div class="text-[10px] text-muted-foreground font-mono">{{ sol.solicitanteRol }}</div>
                              </td>
                              <td class="py-2.5 px-4">
                                <div class="text-foreground font-mono text-[11px]">{{ sol.fechaOriginal }}</div>
                                <div class="text-[10px] text-muted-foreground">{{ sol.horarioOriginal }} · {{ sol.modalidadOriginal }}</div>
                              </td>
                              <td class="py-2.5 px-4">
                                <div class="font-mono font-bold text-[11px] text-foreground">{{ sol.fechaPropuesta }}</div>
                                <div class="text-[10px] text-muted-foreground font-medium">{{ sol.horarioPropuesto }} · {{ sol.modalidadPropuesta }}</div>
                              </td>
                              <td class="py-2.5 px-4">
                                @if (sol.estado === 'APROBADA') {
                                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                    <i class="pi pi-check text-[9px]"></i> Aprobada
                                  </span>
                                } @else if (sol.estado === 'RECHAZADA') {
                                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                    <i class="pi pi-times text-[9px]"></i> Rechazada
                                  </span>
                                } @else {
                                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground border border-border">
                                    {{ sol.estado }}
                                  </span>
                                }
                                <div class="text-[10px] text-muted-foreground mt-0.5 truncate max-w-[140px]" [title]="sol.resolutorNombre || sol.resolutorUsuario || 'Sistema'">
                                  Por: {{ sol.resolutorNombre || sol.resolutorUsuario || 'Sistema' }}
                                </div>
                                @if (sol.fechaResolucion) {
                                  <div class="text-[9px] text-muted-foreground font-mono">
                                    {{ sol.fechaResolucion | date: 'dd/MM/yyyy HH:mm' }}
                                  </div>
                                }
                              </td>
                              <td class="py-2.5 px-4 max-w-[180px]">
                                <div class="text-[11px] text-foreground truncate" [title]="'Motivo: ' + sol.motivo">
                                  <span class="font-semibold text-muted-foreground">Motivo:</span> {{ sol.motivo }}
                                </div>
                                @if (sol.observacionResolucion) {
                                  <div class="text-[10px] text-muted-foreground italic truncate" [title]="'Obs: ' + sol.observacionResolucion">
                                    <span class="font-semibold">Obs:</span> {{ sol.observacionResolucion }}
                                  </div>
                                }
                              </td>
                              <td class="py-2.5 px-4 text-center">
                                <button
                                  type="button"
                                  (click)="verDetalleHistorial(sol)"
                                  class="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer inline-flex items-center justify-center"
                                  title="Ver detalle completo de la solicitud">
                                  <i class="pi pi-eye text-xs"></i>
                                </button>
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                }
              </div>
              }

              @if (!esSoloVicerrector()) {
              <!-- Validación de Cuotas por Grupos Tipológicos (15/30/15) -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-3">
                <div class="flex items-center justify-between border-b border-border pb-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-list-check text-indigo-600"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Validación de Cuotas por Grupos Tipológicos</h4>
                      <p class="text-[10px] text-muted-foreground">Exige la cuota mínima de 15 V/F (G1), 30 Selección Múltiple (G2) y 15 Casos/Emparejamientos (G3) al registrar bancos de preguntas.</p>
                    </div>
                  </div>
                  <span [class]="validarCuotasGrupos ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-muted text-muted-foreground border-border'" class="border rounded-full px-3 py-1 text-[10px] font-mono font-black uppercase">
                    {{ validarCuotasGrupos ? 'ACTIVA' : 'DESACTIVADA' }}
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div class="flex flex-col justify-center space-y-2">
                    <label class="flex items-center gap-3 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        [(ngModel)]="validarCuotasGrupos"
                        class="w-4 h-4 text-purple-600 rounded border-border focus:ring-purple-500 cursor-pointer">
                      <span class="text-xs font-bold text-foreground">
                        Activar validación obligatoria de cuotas por grupo tipológico
                      </span>
                    </label>
                    <p class="text-[10px] text-muted-foreground">
                      Cuando está activado, el docente debe cumplir las cuotas mínimas de cada grupo tipológico configurado abajo para aprobar o registrar su banco de preguntas.
                    </p>
                  </div>

                  <div class="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl space-y-1">
                    <span class="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 block uppercase">Regla de Distribución Tipológica:</span>
                    <p class="text-[11px] text-muted-foreground leading-snug">
                      • <strong>Grupo 1:</strong> Falso y Verdadero (Simple / Complejas) y Premisas ABCD<br>
                      • <strong>Grupo 2:</strong> Selección de la mejor respuesta<br>
                      • <strong>Grupo 3:</strong> Casos clínicos, problemas o subítems de emparejamiento
                    </p>
                  </div>
                </div>
              </div>

              <!-- Control de Habilitación de Estudiantes por Colegiaturas -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-3">
                <div class="flex items-center justify-between border-b border-border pb-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-credit-card text-emerald-600"></i>
                    <div>
                      <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Control de Habilitación de Estudiantes por Colegiaturas</h4>
                      <p class="text-[10px] text-muted-foreground">Exige que los estudiantes tengan cancelada la cuota mínima configurada por parcial para figurar como habilitados al entregar el examen al docente.</p>
                    </div>
                  </div>
                  <span [class]="validarHabilitacionAlumnos ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-muted text-muted-foreground border-border'" class="border rounded-full px-3 py-1 text-[10px] font-mono font-black uppercase">
                    {{ validarHabilitacionAlumnos ? 'ACTIVA' : 'DESACTIVADA' }}
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div class="flex flex-col justify-center space-y-2">
                    <label class="flex items-center gap-3 cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        [(ngModel)]="validarHabilitacionAlumnos"
                        class="w-4 h-4 text-emerald-600 rounded border-border focus:ring-emerald-500 cursor-pointer">
                      <span class="text-xs font-bold text-foreground">
                        Activar control obligatorio de habilitación por cuotas de colegiatura
                      </span>
                    </label>
                    <p class="text-[10px] text-muted-foreground">
                      Cuando está activado, el sistema valida la cuota mínima requerida configurada en cada parcial para autorizar la entrega del examen y generar la planilla oficial de habilitados.
                    </p>
                  </div>

                  <div class="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-1">
                    <span class="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block uppercase">Regla de Habilitación Financiera:</span>
                    <p class="text-[11px] text-muted-foreground leading-snug">
                      • <strong>Activado:</strong> Se aplica la cuota mínima de cada parcial (0 para libre, o 1ª a 5ª cuota según corresponda). Quienes no cumplan figurarán en la lista de no habilitados.<br>
                      • <strong>Desactivado:</strong> Se omite el control de caja. Todos los estudiantes inscritos figurarán habilitados para recibir examen.
                    </p>
                  </div>
                </div>
              </div>

              <!-- Grilla de Configuración: Estructura por Parcial -->
              <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                <div class="flex items-center gap-2 border-b border-border pb-3">
                  <i class="pi pi-question-circle text-amber-600"></i>
                  <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Estructura de Preguntas por Parcial</h4>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  @for (parcial of parcialesConfig(); track parcial.nombre) {
                    <div class="bg-muted/20 border border-border/80 rounded-xl p-4 space-y-3.5 flex flex-col justify-between">
                      <div class="space-y-3">
                        <!-- Cabecera Parcial -->
                        <div class="flex items-center justify-between border-b border-border/60 pb-2">
                          <span class="font-black text-xs text-foreground">{{ parcial.nombre }}</span>
                          <span class="text-[10px] text-muted-foreground font-mono">Configuración</span>
                        </div>

                        <!-- 1. SECCIÓN EXAMEN OFICIAL -->
                        <div class="space-y-2">
                          <div class="flex items-center justify-between">
                            <label class="block text-[9px] font-black uppercase text-purple-900 tracking-wide">
                              <i class="pi pi-file mr-1"></i>Examen (Cuadernillo)
                            </label>
                            <span class="text-[9px] text-muted-foreground">Requerido por examen</span>
                          </div>

                          <!-- Total Preguntas Examen -->
                          <div>
                            <label class="block text-[9px] font-extrabold uppercase text-muted-foreground mb-1">Total de Preguntas</label>
                            <div class="flex items-center gap-2">
                              <input 
                                type="number" 
                                [(ngModel)]="parcial.totalPreguntas" 
                                class="w-20 bg-card border border-border rounded-lg px-2 py-1 text-xs font-mono font-bold">
                              <span class="text-xs text-muted-foreground">preguntas</span>
                            </div>
                          </div>

                          <!-- Distribución por Dificultad Examen -->
                          <div class="grid grid-cols-3 gap-1.5 text-xs">
                            <div>
                              <span class="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1">
                                Fácil
                              </span>
                              <input type="number" [(ngModel)]="parcial.distribucion.facil" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>

                            <div>
                              <span class="bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1">
                                Medio
                              </span>
                              <input type="number" [(ngModel)]="parcial.distribucion.medio" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>

                            <div>
                              <span class="bg-rose-50 text-rose-700 border border-rose-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1">
                                Difícil
                              </span>
                              <input type="number" [(ngModel)]="parcial.distribucion.dificil" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>
                          </div>

                          <!-- Banner de Validación de Suma Examen -->
                          @let sumaExamen = parcial.distribucion.facil + parcial.distribucion.medio + parcial.distribucion.dificil;
                          <div [class]="sumaExamen === parcial.totalPreguntas ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'" class="border rounded-lg p-1.5 text-[10px] font-bold flex items-center justify-between">
                            <div class="flex items-center gap-1">
                              <i [class]="sumaExamen === parcial.totalPreguntas ? 'pi pi-check text-emerald-600' : 'pi pi-exclamation-triangle text-amber-600'"></i>
                              <span>Total examen: {{ sumaExamen }}</span>
                            </div>
                            @if (sumaExamen !== parcial.totalPreguntas) {
                              <span class="text-[9px] text-amber-700 font-normal">(debe sumar {{ parcial.totalPreguntas }})</span>
                            }
                          </div>
                        </div>

                        <hr class="border-t border-border/80" />

                        <!-- 2. SECCIÓN BANCO EXCEL: DIFICULTAD -->
                        <div class="space-y-2">
                          <div class="flex items-center justify-between">
                            <label class="block text-[9px] font-black uppercase text-emerald-800 tracking-wide flex items-center gap-1">
                              <i class="pi pi-file-excel text-emerald-600"></i>Banco Excel: Dificultad
                            </label>
                            <span class="text-[9px] text-muted-foreground">Mínimos requeridos</span>
                          </div>

                          <!-- Total Mínimo Banco -->
                          <div>
                            <label class="block text-[9px] font-extrabold uppercase text-muted-foreground mb-1">Total Mínimo Banco</label>
                            <div class="flex items-center gap-2">
                              <input 
                                type="number" 
                                [(ngModel)]="parcial.bancoTotal" 
                                class="w-20 bg-card border border-border rounded-lg px-2 py-1 text-xs font-mono font-bold">
                              <span class="text-xs text-muted-foreground">preguntas mín.</span>
                            </div>
                          </div>

                          <!-- Distribución Dificultad Banco -->
                          <div class="grid grid-cols-3 gap-1.5 text-xs">
                            <div>
                              <span class="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1">
                                Fácil mín.
                              </span>
                              <input type="number" [(ngModel)]="parcial.bancoDistribucion.facil" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>

                            <div>
                              <span class="bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1">
                                Medio mín.
                              </span>
                              <input type="number" [(ngModel)]="parcial.bancoDistribucion.medio" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>

                            <div>
                              <span class="bg-rose-50 text-rose-700 border border-rose-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1">
                                Difícil mín.
                              </span>
                              <input type="number" [(ngModel)]="parcial.bancoDistribucion.dificil" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>
                          </div>

                          <!-- Banner Suma Banco Dificultad -->
                          @let sumaBancoDif = parcial.bancoDistribucion.facil + parcial.bancoDistribucion.medio + parcial.bancoDistribucion.dificil;
                          <div [class]="sumaBancoDif >= parcial.bancoTotal ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'" class="border rounded-lg p-1.5 text-[10px] font-bold flex items-center justify-between">
                            <div class="flex items-center gap-1">
                              <i [class]="sumaBancoDif >= parcial.bancoTotal ? 'pi pi-check text-emerald-600' : 'pi pi-info-circle text-amber-600'"></i>
                              <span>Suma mínimos: {{ sumaBancoDif }}</span>
                            </div>
                            @if (sumaBancoDif !== parcial.bancoTotal) {
                              <span class="text-[9px] text-amber-700 font-normal">(banco exige {{ parcial.bancoTotal }})</span>
                            }
                          </div>
                        </div>

                        <hr class="border-t border-border/80" />

                        <!-- 3. SECCIÓN BANCO EXCEL: GRUPOS TIPOLÓGICOS -->
                        <div class="space-y-2" [class.opacity-60]="!validarCuotasGrupos">
                          <div class="flex items-center justify-between">
                            <label class="block text-[9px] font-black uppercase text-indigo-900 tracking-wide flex items-center gap-1">
                              <i class="pi pi-list text-indigo-600"></i>Banco Excel: Grupos
                            </label>
                            @if (validarCuotasGrupos) {
                              <span class="bg-indigo-100 text-indigo-800 text-[8px] font-black px-1.5 py-0.5 rounded uppercase">Habilitado</span>
                            } @else {
                              <span class="bg-slate-200 text-slate-700 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Desactivado</span>
                            }
                          </div>

                          <!-- Cuotas por Grupo (G1, G2, G3) -->
                          <div class="grid grid-cols-3 gap-1.5 text-xs">
                            <div>
                              <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1" title="Falso y Verdadero / Premisas ABCD">
                                G1 mín.
                              </span>
                              <input type="number" [(ngModel)]="parcial.bancoGrupos.g1" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>

                            <div>
                              <span class="bg-sky-50 text-sky-700 border border-sky-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1" title="Selección de la Mejor Respuesta">
                                G2 mín.
                              </span>
                              <input type="number" [(ngModel)]="parcial.bancoGrupos.g2" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>

                            <div>
                              <span class="bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-black px-1 py-0.5 rounded block text-center mb-1" title="Casos Clínicos y Emparejamiento">
                                G3 mín.
                              </span>
                              <input type="number" [(ngModel)]="parcial.bancoGrupos.g3" class="w-full bg-card border border-border rounded-lg p-1 text-xs font-mono font-bold text-center">
                            </div>
                          </div>

                          <div class="text-[9px] leading-tight">
                            @if (!validarCuotasGrupos) {
                              <span class="text-amber-800 font-medium">Validación tipológica desactivada arriba. No bloqueará la subida del Excel.</span>
                            } @else {
                              <span class="text-muted-foreground">Mínimos requeridos para G1 (F/V, Premisas), G2 (Selección) y G3 (Casos/Emparej.).</span>
                            }
                          </div>
                        </div>

                        <hr class="border-t border-border/80" />

                        <!-- 4. SECCIÓN HABILITACIÓN POR COLEGIATURA -->
                        <div class="space-y-1.5 border rounded-xl p-2.5 transition-all"
                          [class]="validarHabilitacionAlumnos ? 'bg-emerald-50/70 border-emerald-200' : 'bg-muted/40 border-border opacity-60'">
                          <div class="flex items-center justify-between">
                            <label class="block text-[9px] font-black uppercase tracking-wide flex items-center gap-1"
                              [class]="validarHabilitacionAlumnos ? 'text-emerald-950' : 'text-muted-foreground'">
                              <i class="pi pi-credit-card" [class]="validarHabilitacionAlumnos ? 'text-emerald-700' : 'text-muted-foreground'"></i>Habilitación Alumnos
                            </label>
                            @if (validarHabilitacionAlumnos) {
                              <span class="text-[8px] font-bold px-1.5 py-0.5 rounded uppercase"
                                [class]="parcial.cuotaHabilitacion > 0 ? 'bg-emerald-200 text-emerald-950 font-black' : 'bg-slate-200 text-slate-700'">
                                {{ parcial.cuotaHabilitacion > 0 ? (parcial.cuotaHabilitacion + 'ª Cuota mín.') : 'Sin restricción' }}
                              </span>
                            } @else {
                              <span class="bg-slate-200 text-slate-700 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Desactivado</span>
                            }
                          </div>

                          <div>
                            <select [(ngModel)]="parcial.cuotaHabilitacion" [disabled]="!validarHabilitacionAlumnos" class="w-full bg-card border border-border rounded-lg p-1.5 text-xs font-bold text-foreground focus:ring-2 focus:ring-emerald-500 disabled:bg-muted/50 disabled:cursor-not-allowed">
                              <option [ngValue]="0">0 - Ninguna (Todos habilitados)</option>
                              <option [ngValue]="1">1 - 1ª Cuota cancelada</option>
                              <option [ngValue]="2">2 - 2ª Cuota cancelada</option>
                              <option [ngValue]="3">3 - 3ª Cuota cancelada</option>
                              <option [ngValue]="4">4 - 4ª Cuota cancelada</option>
                              <option [ngValue]="5">5 - 5ª Cuota cancelada</option>
                            </select>
                          </div>
                          <p class="text-[8.5px] leading-tight">
                            @if (validarHabilitacionAlumnos) {
                              <span class="text-muted-foreground">Exigencia para figurar como habilitado en la lista de entrega al docente.</span>
                            } @else {
                              <span class="text-amber-800 font-medium">Control desactivado globalmente arriba. Todos los alumnos figurarán habilitados.</span>
                            }
                          </p>
                        </div>

                      </div>
                    </div>
                  }
                </div>
              </div>

              <div class="rounded-xl border border-purple-200 bg-purple-50/50 p-5 shadow-xs space-y-4">
                <div class="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div><h4 class="text-xs font-black uppercase tracking-wider text-purple-950">Verificación previa a la generación</h4><p class="text-[10px] text-muted-foreground">Habilita la revisión de bancos validados por sede o por carrera. La regla de carrera tiene prioridad.</p></div>
                  <span class="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-black text-amber-800">Deshabilitada por defecto</span>
                </div>
                <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label class="text-[10px] font-extrabold uppercase text-muted-foreground">Sede<select [(ngModel)]="verificacionSedeCodigo" (ngModelChange)="cambiarSedeVerificacion($event)" [disabled]="guardandoVerificacion()" class="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-2 text-xs font-bold"><option value="">Seleccionar sede</option>@for (sede of sedesCatalogo; track sede.branchOfficeId) {<option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>}</select></label>
                  <label class="text-[10px] font-extrabold uppercase text-muted-foreground">Carrera (opcional)<select [(ngModel)]="verificacionCarreraCodigo" (ngModelChange)="actualizarNombreCarreraVerificacion()" [disabled]="!verificacionSedeCodigo || cargandoCarrerasVerificacion || guardandoVerificacion()" class="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-2 text-xs"><option value="">{{ cargandoCarrerasVerificacion ? 'Cargando carreras desde SEA...' : verificacionSedeCodigo ? 'Toda la sede (todas las carreras)' : 'Selecciona una sede primero' }}</option>@for (carrera of carrerasVerificacion; track carrera.careerCode) {<option [value]="carrera.careerCode">{{ carrera.careerCode }} · {{ carrera.careerName }}</option>}</select></label>
                  <label class="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-bold md:mt-[18px]"><input type="checkbox" [(ngModel)]="verificacionHabilitada" [disabled]="guardandoVerificacion()" class="h-4 w-4 accent-purple-700"> Habilitar verificación</label>
                </div>
                @if (errorCarrerasVerificacion) { <p class="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900"><i class="pi pi-exclamation-triangle mr-1"></i>{{ errorCarrerasVerificacion }}</p> }
                <div class="flex flex-wrap items-center justify-between gap-3"><p class="text-[10px] text-muted-foreground">Al activar una regla, los exámenes validados y aún no generados pasarán a revisión pendiente.</p><button type="button" (click)="guardarReglaVerificacion()" [disabled]="guardandoVerificacion() || !verificacionSedeCodigo" class="rounded-xl bg-purple-700 px-4 py-2 text-xs font-black text-white disabled:opacity-50"><i class="pi pi-save mr-1"></i>{{ guardandoVerificacion() ? 'Guardando...' : 'Guardar regla' }}</button></div>
                @if (configuracionesVerificacion().length) {<div class="overflow-x-auto rounded-lg border border-border bg-card"><table class="w-full text-left text-[11px]"><thead class="bg-muted/50 font-extrabold uppercase text-muted-foreground"><tr><th class="p-2">Sede</th><th class="p-2">Carrera</th><th class="p-2">Estado</th><th class="p-2">Actualizado</th><th class="p-2 text-right">Acción</th></tr></thead><tbody class="divide-y divide-border">@for (regla of configuracionesVerificacion(); track regla.id || regla.sedeCodigo + regla.carreraCodigo) {<tr><td class="p-2 font-bold">{{ regla.sedeNombre }} ({{ regla.sedeCodigo }})</td><td class="p-2">{{ regla.carreraNombre || 'Todas las carreras' }}<span class="block text-muted-foreground">{{ regla.carreraCodigo || 'GENERAL' }}</span></td><td class="p-2"><span [class]="regla.habilitada ? 'text-emerald-700' : 'text-slate-500'" class="font-black">{{ regla.habilitada ? 'HABILITADA' : 'DESHABILITADA' }}</span></td><td class="p-2 text-muted-foreground">{{ regla.actualizadoEn | date:'dd/MM/yyyy HH:mm' }}</td><td class="p-2 text-right"><button type="button" (click)="cambiarEstadoReglaVerificacion(regla)" [disabled]="guardandoVerificacion()" [class]="regla.habilitada ? 'border-rose-200 text-rose-700 hover:bg-rose-50' : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'" class="rounded-lg border bg-card px-3 py-1.5 text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-50"><i [class]="regla.habilitada ? 'pi pi-ban mr-1' : 'pi pi-check-circle mr-1'"></i>{{ guardandoVerificacion() ? 'Guardando...' : regla.habilitada ? 'Inactivar regla' : 'Reactivar regla' }}</button></td></tr>}</tbody></table></div>}
              </div>
              }

            </div>
          }

          <!-- ============================================================ -->
          <!-- TAB 5: CONFIGURACIÓN DE TIEMPOS (NAV APARTE) -->
          <!-- ============================================================ -->
          @if (tabActual() === 'tiempos') {
            <div class="space-y-6 animate-fade-in">
              
              <!-- Sub-Cabecera de Tiempos -->
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 class="text-base font-black text-foreground">Configuración de Tiempos y Políticas de Seguridad</h3>
                  <p class="text-xs text-muted-foreground">Define los umbrales de anticipación, candados de edición y restricciones de liberación de exámenes.</p>
                </div>

                <div class="flex items-center gap-3">
                  <div class="flex items-center gap-2 bg-muted border border-border rounded-xl px-3 py-1.5 shadow-2xs">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Gestión:</span>
                    <select [(ngModel)]="gestionTiempos" class="bg-transparent text-xs font-black text-foreground outline-none cursor-pointer">
                      <option value="1/2026">Gestión 1/2026</option>
                      <option value="2/2026">Gestión 2/2026 (Activa)</option>
                      <option value="3/2026">Gestión 3/2026</option>
                    </select>
                  </div>

                  <button 
                    (click)="guardarTiempos()"
                    class="bg-blue-700 hover:bg-blue-800 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer">
                    <i class="pi pi-save"></i>
                    <span>Guardar Tiempos</span>
                  </button>
                </div>
              </div>

              <!-- Grilla Principal: Parámetros de Tiempos + Políticas de Candado -->
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                <!-- Columna Izquierda: Parámetros de Tiempos -->
                <div class="lg:col-span-7 bg-card border border-border rounded-2xl p-6 shadow-2xs space-y-4">
                  <div class="flex items-center gap-2 border-b border-border pb-3">
                    <i class="pi pi-clock text-blue-600 font-bold"></i>
                    <h4 class="text-xs font-black uppercase tracking-wider text-foreground">Parámetros Cronológicos de Exámenes</h4>
                  </div>

                  <div class="space-y-4">
                    
                    <!-- Parámetro 1 -->
                    <div class="p-3.5 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                      <label class="block text-xs font-black text-foreground">
                        Minutos antes del examen para entrega
                      </label>
                      <p class="text-[11px] text-muted-foreground">Anticipación mínima para habilitar el retiro de sobres en jefatura.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="tiempoMinutosAntesEntrega" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-mono font-bold text-foreground">
                        <span class="text-xs font-bold text-muted-foreground font-mono">min</span>
                      </div>
                    </div>

                    <!-- Parámetro 1.1: Minutos mínimos para devolución de examen -->
                    <div class="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1.5">
                      <label class="block text-xs font-black text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                        <i class="pi pi-clock text-amber-600"></i>
                        <span>Minutos mínimos transcurridos para registrar devolución</span>
                      </label>
                      <p class="text-[11px] text-muted-foreground">Tiempo pedagógico mínimo transcurrido tras el inicio del examen para habilitar el paso a Devuelto (por defecto 45 min).</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="tiempoMinutosMinimosDevolucion" min="0" max="1440" step="1" class="w-full bg-card border border-amber-300 dark:border-amber-700 rounded-lg p-2 text-xs font-mono font-black text-amber-700 dark:text-amber-300">
                        <span class="text-xs font-bold text-amber-800 dark:text-amber-300 font-mono">minutos</span>
                      </div>
                    </div>

                    <div class="p-3.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 space-y-1.5">
                      <label class="block text-xs font-black text-purple-950 dark:text-purple-200 flex items-center gap-1.5">
                        <i class="pi pi-desktop text-purple-600"></i>
                        <span>Duración predeterminada del examen virtual</span>
                      </label>
                      <p class="text-[11px] text-muted-foreground">Se hereda al crear cada sala virtual. El valor inicial es de 45 minutos.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="duracionExamenVirtualMinutos" min="1" max="480" step="1" class="w-full bg-card border border-purple-300 dark:border-purple-700 rounded-lg p-2 text-xs font-mono font-black text-purple-700 dark:text-purple-300">
                        <span class="text-xs font-bold text-purple-800 dark:text-purple-300 font-mono">minutos</span>
                      </div>
                    </div>

                    <div class="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-1.5">
                      <label class="block text-xs font-black text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                        <i class="pi pi-hourglass text-indigo-600"></i>
                        <span>Cuenta regresiva antes de iniciar el examen virtual</span>
                      </label>
                      <p class="text-[11px] text-muted-foreground">Al iniciar el docente, los estudiantes verán este conteo antes de recibir las preguntas. El valor recomendado es de 15 segundos.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="cuentaRegresivaInicioVirtualSegundos" min="0" max="120" step="1" class="w-full bg-card border border-indigo-300 dark:border-indigo-700 rounded-lg p-2 text-xs font-mono font-black text-indigo-700 dark:text-indigo-300">
                        <span class="text-xs font-bold text-indigo-800 dark:text-indigo-300 font-mono">segundos</span>
                      </div>
                    </div>

                    <!-- Parámetro 2 -->
                    <div class="p-3.5 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                      <label class="block text-xs font-black text-foreground">
                        Horas antes para mostrar opción Generar Examen
                      </label>
                      <p class="text-[11px] text-muted-foreground">Ventana de tiempo previa para generar los cuadernillos oficiales.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="tiempoHorasAntesGeneracion" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-mono font-bold text-foreground">
                        <span class="text-xs font-bold text-muted-foreground font-mono">horas</span>
                      </div>
                    </div>

                    <!-- Parámetro 3 -->
                    <div class="p-3.5 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                      <label class="block text-xs font-black text-foreground">
                        Horas post-entrega para mostrar patrón (3-Hour Lock)
                      </label>
                      <p class="text-[11px] text-muted-foreground">Tiempo de resguardo criptográfico del patrón de respuestas OMR.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="tiempoHorasPostPatron" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-mono font-bold text-foreground">
                        <span class="text-xs font-bold text-muted-foreground font-mono">horas</span>
                      </div>
                    </div>

                    <!-- Parámetro 4 -->
                    <div class="p-3.5 rounded-xl bg-muted/30 border border-border/70 space-y-1.5">
                      <label class="block text-xs font-black text-foreground">
                        Horas antes para liberación lista de exámenes
                      </label>
                      <p class="text-[11px] text-muted-foreground">Publicación en el módulo de evaluaciones por día del docente.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="tiempoHorasAntesLista" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-mono font-bold text-foreground">
                        <span class="text-xs font-bold text-muted-foreground font-mono">horas</span>
                      </div>
                    </div>

                    <!-- Parámetro 5: NUEVO CANDADO 72 HORAS (Captura 2) -->
                    <div class="p-3.5 rounded-xl bg-purple-50/40 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800 space-y-1.5">
                      <label class="block text-xs font-black text-purple-950 dark:text-purple-200 flex items-center gap-1.5">
                        <i class="pi pi-lock text-purple-600"></i>
                        <span>Horas antes para bloqueo estricto del Rol de Exámenes (Candado 72 Horas)</span>
                      </label>
                      <p class="text-[11px] text-muted-foreground">Bloquea la edición o reprogramación de exámenes en el calendario.</p>
                      <div class="flex items-center gap-2 pt-1 max-w-xs">
                        <input type="number" [(ngModel)]="tiempoHorasCandado72" class="w-full bg-card border border-border rounded-lg p-2 text-xs font-mono font-black text-purple-700 dark:text-purple-300">
                        <span class="text-xs font-bold text-purple-800 dark:text-purple-300 font-mono">horas</span>
                      </div>
                    </div>

                  </div>
                </div>

                <!-- Columna Derecha: Tarjetas de Políticas de Seguridad (Captura 2) -->
                <div class="lg:col-span-5 space-y-4">
                  
                  <!-- Card Oficial de Candado 72 Horas (Idéntico a Captura 2) -->
                  <div class="p-4 bg-card border border-border rounded-2xl flex items-start gap-3 shadow-2xs hover:border-teal-500/40 transition-colors">
                    <div class="text-teal-600 text-lg mt-0.5 shrink-0">
                      <i class="pi pi-lock"></i>
                    </div>
                    <div class="space-y-1">
                      <h5 class="text-xs font-black text-foreground">Candado {{ tiempoHorasCandado72 }} Horas:</h5>
                      <p class="text-xs text-muted-foreground leading-relaxed">
                        Bloqueo estricto del Rol de Exámenes {{ tiempoHorasCandado72 }}h antes de la prueba.
                      </p>
                    </div>
                  </div>

                  <!-- Card Informativa de Patrón OMR Encriptado -->
                  <div class="p-4 bg-card border border-border rounded-2xl flex items-start gap-3 shadow-2xs hover:border-amber-500/40 transition-colors">
                    <div class="text-amber-600 text-lg mt-0.5 shrink-0">
                      <i class="pi pi-shield"></i>
                    </div>
                    <div class="space-y-1">
                      <h5 class="text-xs font-black text-foreground">Protocolo 3-Hour Answer Lock:</h5>
                      <p class="text-xs text-muted-foreground leading-relaxed">
                        El patrón de respuestas oficial permanece encriptado en el servidor y solo se revela {{ tiempoHorasPostPatron }}h después del inicio oficial del examen.
                      </p>
                    </div>
                  </div>

                  <!-- Card Motor de generación -->
                  <div class="p-4 bg-card border border-border rounded-2xl flex items-start gap-3 shadow-2xs hover:border-purple-500/40 transition-colors">
                    <div class="text-purple-600 text-lg mt-0.5 shrink-0">
                      <i class="pi pi-bolt"></i>
                    </div>
                    <div class="space-y-1">
                      <h5 class="text-xs font-black text-foreground">Generación anticipada:</h5>
                      <p class="text-xs text-muted-foreground leading-relaxed">
                        Los cuadernillos se compilan {{ tiempoHorasAntesGeneracion }}h antes para permitir la revisión de variantes e impresión controlada en sobre cerrado.
                      </p>
                    </div>
                  </div>

                </div>

              </div>

            </div>
          }

        </div>
      </div>

      <!-- MODAL PARA NUEVO / EDITAR CAMPUS -->
      @if (dialogCampus()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            
            <div class="flex items-center justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2">
                <div class="h-8 w-8 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center">
                  <i class="pi pi-building"></i>
                </div>
                <h3 class="text-base font-black text-foreground">{{ campusEditando() ? 'Editar configuración del Campus' : 'Configurar Campus' }}</h3>
              </div>
              <button (click)="cerrarModalCampus()" class="text-muted-foreground hover:text-foreground p-1 cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            
            <div class="space-y-3.5 text-xs">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block font-bold text-muted-foreground mb-1">Campus institucional SEA</label>
                  <input type="text" [value]="formCampusNombre" readonly class="w-full bg-muted border border-border rounded-lg p-2 font-bold text-foreground opacity-80">
                </div>

                <div>
                  <label class="block font-bold text-muted-foreground mb-1">Sede institucional</label>
                  <input type="text" [value]="formCampusSede" readonly class="w-full bg-muted border border-border rounded-lg p-2 font-bold text-foreground opacity-80">
                </div>
              </div>

              <div>
                <div>
                  <label class="block font-bold text-muted-foreground mb-1">Dirección / Ubicación</label>
                  <input type="text" [(ngModel)]="formCampusDireccion" placeholder="Ej: Av. Heroínas esq. Ayacucho" class="w-full bg-muted border border-border rounded-lg p-2 font-medium text-foreground">
                </div>
              </div>

              <!-- GESTIÓN DINÁMICA DE MÚLTIPLES CORREOS POR CAMPUS -->
              <div class="space-y-2 pt-1 border-t border-border">
                <div class="flex items-center justify-between">
                  <label class="block font-black text-purple-900 uppercase text-[10px] tracking-wider">
                    Correos de Evaluaciones (Buzones Oficiales)
                  </label>
                  <span class="text-[10px] text-muted-foreground font-bold font-mono">
                    {{ formCampusCorreos().length }} correo(s)
                  </span>
                </div>

                <!-- Input para agregar nuevo correo -->
                <div class="flex items-center gap-2">
                  <input 
                    type="email" 
                    [(ngModel)]="nuevoCorreoInput" 
                    (keydown.enter)="agregarCorreoCampusForm()"
                    placeholder="ej: evaluaciones.cbba@unitepc.edu.bo"
                    class="w-full bg-muted border border-border rounded-lg p-2 text-xs font-mono text-foreground outline-none focus:border-purple-600">
                  
                  <button 
                    (click)="agregarCorreoCampusForm()"
                    type="button"
                    class="px-3 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0">
                    <i class="pi pi-plus text-[10px]"></i>
                    <span>Agregar</span>
                  </button>
                </div>

                <!-- Lista de Correos Registrados -->
                <div class="bg-muted/40 border border-border rounded-xl p-2.5 max-h-32 overflow-y-auto space-y-1.5">
                  @for (email of formCampusCorreos(); track $index; let idx = $index) {
                    <div class="flex items-center justify-between bg-card border border-border px-2.5 py-1.5 rounded-lg text-xs font-mono">
                      <div class="flex items-center gap-1.5 text-purple-950 font-bold">
                        <i class="pi pi-envelope text-purple-600 text-[10px]"></i>
                        <span>{{ email }}</span>
                      </div>
                      <button 
                        (click)="eliminarCorreoCampusForm(idx)"
                        title="Eliminar correo"
                        class="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1 rounded transition-colors cursor-pointer">
                        <i class="pi pi-trash text-[11px]"></i>
                      </button>
                    </div>
                  }
                  @if (formCampusCorreos().length === 0) {
                    <div class="text-center py-2 text-muted-foreground text-[11px] italic">
                      No hay correos agregados. Añade al menos uno para las notificaciones.
                    </div>
                  }
                </div>
                <p class="text-[10px] text-muted-foreground">
                  * Las evaluaciones de este campus se despacharán a todos los correos registrados en esta lista.
                </p>
              </div>

            </div>

            <div class="flex justify-end gap-2 pt-3 border-t border-border">
              <button (click)="cerrarModalCampus()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer">Cancelar</button>
              <button (click)="guardarCampusModal()" [disabled]="!formCampusCatalogoKey || cargandoCatalogo()" class="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">Guardar Cambios</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL PARA ASIGNAR CARRERA A CAMPUS -->
      @if (dialogAsignarCarrera()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <h3 class="text-base font-black text-foreground">Asignar Carrera a Campus</h3>
            
            <div class="space-y-3 text-xs">
              <div>
                <label class="block font-bold text-muted-foreground mb-1">Campus</label>
                <select [(ngModel)]="formAsignarCampus" (ngModelChange)="cambioCampusAsignarCarrera()" [disabled]="cargandoCatalogo() || !listaCampus.length" class="w-full bg-muted border border-border rounded-lg p-2 font-bold text-foreground">
                  @for (c of listaCampus; track c.id) {
                    <option [value]="c.nombre">{{ c.nombre }} ({{ c.sede }})</option>
                  }
                </select>
              </div>

              <div>
                <div class="flex items-center justify-between gap-2 mb-1">
                  <label class="block font-bold text-muted-foreground">Carreras a asignar</label>
                  <span class="text-[10px] font-black text-purple-700">{{ carrerasSeleccionadasCampus.size }} seleccionadas</span>
                </div>
                @if (campusSeleccionadoParaCarrera(); as campus) {
                  <p class="mt-1 text-[10px] text-muted-foreground">Carreras de la sede {{ campus.sede }}. El campus seleccionado no puede recibir carreras de otra sede.</p>
                }
                @if (cargandoCarrerasParaCampus()) {
                  <div class="mt-2 rounded-lg border border-border bg-muted/50 px-3 py-4 text-center text-[11px] text-muted-foreground">
                    <i class="pi pi-spin pi-spinner mr-1"></i> Cargando carreras oficiales de la sede...
                  </div>
                } @else if (carrerasDisponiblesParaCampus().length) {
                  <div class="mt-2 max-h-56 overflow-y-auto rounded-lg border border-border bg-muted/30 p-2 space-y-1">
                    @for (carrera of carrerasDisponiblesParaCampus(); track carrera.id) {
                      <label class="flex items-start gap-2 rounded-md border border-transparent px-2.5 py-2 cursor-pointer hover:bg-card hover:border-border transition-colors">
                        <input type="checkbox" [checked]="carrerasSeleccionadasCampus.has(carrera.id)" (change)="toggleCarreraParaCampus(carrera, $event)" class="mt-0.5 h-4 w-4 accent-purple-700">
                        <span class="font-semibold text-foreground leading-4">{{ carrera.nombre }}</span>
                      </label>
                    }
                  </div>
                } @else {
                  <div class="mt-2 rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted-foreground">
                    No hay carreras oficiales disponibles para la sede de este campus.
                  </div>
                }
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button (click)="cerrarModalAsignarCarrera()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground">Cancelar</button>
              <button (click)="guardarAsignacionCarreraModal()" [disabled]="cargandoCarrerasParaCampus() || guardandoAsignacionCarrera() || !campusSeleccionadoParaCarrera()" class="px-5 py-2 rounded-xl bg-purple-700 text-white text-xs font-black disabled:opacity-50">
                @if (guardandoAsignacionCarrera()) {
                  <i class="pi pi-spin pi-spinner mr-1"></i> Guardando...
                } @else {
                  Guardar asignaciones
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL PARA USUARIO EVALUADOR -->
      @if (dialogUsuario()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <h3 class="text-base font-black text-foreground">{{ usuarioEditando() ? 'Editar Evaluador' : 'Agregar Evaluador' }}</h3>
            
            <div class="space-y-3 text-xs">
              <div>
                <label class="block font-bold text-muted-foreground mb-1">Nombre Completo</label>
                <input type="text" [(ngModel)]="formUsuarioNombre" class="w-full bg-muted border border-border rounded-lg p-2 font-bold text-foreground">
              </div>

              <div>
                <label class="block font-bold text-muted-foreground mb-1">Correo Institucional</label>
                <input type="email" [(ngModel)]="formUsuarioEmail" class="w-full bg-muted border border-border rounded-lg p-2 font-medium text-foreground">
              </div>

              <div>
                <label class="block font-bold text-muted-foreground mb-1">Campus Principal</label>
                <select [(ngModel)]="formUsuarioCampus" class="w-full bg-muted border border-border rounded-lg p-2 font-bold text-foreground">
                  @for (c of listaCampus; track c.id) {
                    <option [value]="c.nombre">{{ c.nombre }}</option>
                  }
                </select>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button (click)="cerrarModalUsuario()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground">Cancelar</button>
              <button (click)="guardarUsuarioModal()" class="px-5 py-2 rounded-xl bg-purple-700 text-white text-xs font-black">Guardar</button>
            </div>
          </div>
        </div>
      }

      <!-- Modal para Rechazar Solicitud de Modificación con Observación -->
      @if (modalRechazoAbierta() && solicitudParaRechazar()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div class="bg-card border border-border rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div class="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
              <div class="flex items-center gap-2 text-rose-600 font-black text-sm">
                <i class="pi pi-exclamation-triangle"></i>
                <span>Rechazar Solicitud de Reprogramación</span>
              </div>
              <button (click)="cerrarModalRechazo()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 space-y-4 text-xs">
              <div class="p-3 bg-muted/30 rounded-xl space-y-1">
                <div class="font-bold text-foreground">{{ solicitudParaRechazar()?.materiaNombre }} ({{ solicitudParaRechazar()?.grupo }})</div>
                <div class="text-[10px] text-muted-foreground font-mono">Solicitado por: {{ solicitudParaRechazar()?.solicitanteNombre }}</div>
                <div class="text-[11px] text-muted-foreground italic">"{{ solicitudParaRechazar()?.motivo }}"</div>
              </div>
              <div>
                <label class="block font-bold text-foreground mb-1">Observación o motivo de rechazo (opcional):</label>
                <textarea 
                  [(ngModel)]="observacionRechazo" 
                  rows="3" 
                  class="w-full bg-background border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-rose-500 focus:outline-none"
                  placeholder="Explica al director por qué se rechaza la solicitud..."></textarea>
              </div>
            </div>
            <div class="flex items-center justify-end gap-2 border-t border-border px-5 py-3 bg-muted/10">
              <button (click)="cerrarModalRechazo()" class="px-3 py-1.5 rounded-xl border border-border text-xs font-bold hover:bg-muted text-muted-foreground cursor-pointer">
                Cancelar
              </button>
              <button 
                (click)="confirmarRechazo()" 
                [disabled]="procesandoSolicitudId() !== null"
                class="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50">
                @if (procesandoSolicitudId() !== null) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                }
                <span>Confirmar Rechazo</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Modal para Aprobar Solicitud de Modificación con Observación Opcional -->
      @if (modalAprobacionAbierta() && solicitudParaAprobar(); as sol) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div class="bg-card border border-border rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div class="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
              <div class="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-black text-sm">
                <i class="pi pi-check-circle"></i>
                <span>Aprobar Reprogramación de Examen</span>
              </div>
              <button (click)="cerrarModalAprobacion()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 space-y-4 text-xs">
              <div class="p-3 bg-muted/30 rounded-xl space-y-2">
                <div class="font-bold text-foreground text-sm">{{ sol.materiaNombre }} <span class="text-xs font-mono text-muted-foreground">({{ sol.grupo }})</span></div>
                <div class="text-[11px] text-muted-foreground font-mono">Solicitante: <span class="text-foreground font-medium">{{ sol.solicitanteNombre }}</span></div>
                
                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-border/50 text-[11px]">
                  <div class="p-2 rounded-lg bg-background border border-border/60">
                    <span class="text-[10px] uppercase font-bold text-muted-foreground block mb-0.5">Horario Original</span>
                    <div class="font-mono text-foreground">{{ sol.fechaOriginal }}</div>
                    <div class="text-[10px] text-muted-foreground">{{ sol.horarioOriginal }} · {{ sol.modalidadOriginal }}</div>
                  </div>
                  <div class="p-2 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <span class="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400 block mb-0.5">Nuevo Horario</span>
                    <div class="font-mono font-bold text-emerald-700 dark:text-emerald-300">{{ sol.fechaPropuesta }}</div>
                    <div class="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">{{ sol.horarioPropuesto }} · {{ sol.modalidadPropuesta }}</div>
                  </div>
                </div>

                <div class="pt-2 text-[11px]">
                  <span class="font-bold text-muted-foreground">Motivo académico:</span>
                  <p class="text-foreground italic mt-0.5">"{{ sol.motivo }}"</p>
                </div>
              </div>

              <div>
                <label class="block font-bold text-foreground mb-1">Observación o visto bueno (opcional):</label>
                <textarea 
                  [(ngModel)]="observacionAprobacion" 
                  rows="2" 
                  class="w-full bg-background border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Nota u observación de Vicerrectorado (opcional)..."></textarea>
              </div>
            </div>
            <div class="flex items-center justify-end gap-2 border-t border-border px-5 py-3 bg-muted/10">
              <button (click)="cerrarModalAprobacion()" class="px-3 py-1.5 rounded-xl border border-border text-xs font-bold hover:bg-muted text-muted-foreground cursor-pointer">
                Cancelar
              </button>
              <button 
                (click)="confirmarAprobacion()" 
                [disabled]="procesandoSolicitudId() !== null"
                class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50">
                @if (procesandoSolicitudId() !== null) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                } @else {
                  <i class="pi pi-check text-xs"></i>
                }
                <span>Confirmar Aprobación</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Modal Detalle Solicitud Historial (Lectura) -->
      @if (modalDetalleHistorialAbierta() && solicitudDetalleHistorial(); as sol) {
        <div class="fixed inset-0 bg-background/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-scale-in">
            <div class="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/20">
              <div class="flex items-center gap-2">
                @if (sol.estado === 'APROBADA') {
                  <span class="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-sm border border-emerald-500/20">
                    <i class="pi pi-check"></i>
                  </span>
                } @else {
                  <span class="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center text-sm border border-rose-500/20">
                    <i class="pi pi-times"></i>
                  </span>
                }
                <div>
                  <h3 class="text-xs font-bold text-foreground">Detalle de Solicitud Procesada</h3>
                  <p class="text-[10px] text-muted-foreground font-mono">ID: {{ sol.id }}</p>
                </div>
              </div>
              <button (click)="cerrarModalDetalleHistorial()" class="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted cursor-pointer">
                <i class="pi pi-times text-xs"></i>
              </button>
            </div>
            
            <div class="p-5 space-y-3.5 text-xs">
              <!-- Estado y fecha de resolución -->
              <div class="flex items-center justify-between p-3 rounded-xl border"
                [class]="sol.estado === 'APROBADA' 
                  ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800' 
                  : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800'">
                <div>
                  <span class="text-[10px] font-bold uppercase tracking-wider block"
                    [class]="sol.estado === 'APROBADA' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'">
                    Estado de la solicitud
                  </span>
                  <span class="text-sm font-black"
                    [class]="sol.estado === 'APROBADA' ? 'text-emerald-800 dark:text-emerald-300' : 'text-rose-800 dark:text-rose-300'">
                    {{ sol.estado }}
                  </span>
                </div>
                <div class="text-right">
                  <span class="text-[10px] text-muted-foreground block">Fecha de resolución</span>
                  <span class="text-xs font-mono font-bold text-foreground">
                    {{ sol.fechaResolucion ? (sol.fechaResolucion | date: 'dd/MM/yyyy HH:mm') : 'No registrada' }}
                  </span>
                </div>
              </div>

              <!-- Contexto Académico -->
              <div class="bg-muted/20 border border-border rounded-xl p-3 space-y-1.5">
                <div class="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Contexto Académico</div>
                <div class="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span class="text-muted-foreground">Materia:</span>
                    <p class="font-bold text-foreground">{{ sol.materiaNombre }} ({{ sol.grupo }})</p>
                  </div>
                  <div>
                    <span class="text-muted-foreground">Carrera / Sede:</span>
                    <p class="font-bold text-foreground">{{ sol.carreraCodigo }} · Sede {{ sol.sedeCodigo }}</p>
                  </div>
                  <div>
                    <span class="text-muted-foreground">Solicitado por:</span>
                    <p class="font-bold text-foreground">{{ sol.solicitanteNombre }}</p>
                    <span class="text-[10px] text-muted-foreground font-mono">{{ sol.solicitanteRol }}</span>
                  </div>
                  <div>
                    <span class="text-muted-foreground">Fecha de solicitud:</span>
                    <p class="font-bold text-foreground font-mono">{{ sol.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</p>
                  </div>
                </div>
              </div>

              <!-- Comparación Original vs Propuesto -->
              <div class="grid grid-cols-2 gap-2 text-[11px]">
                <div class="p-3 bg-muted/30 border border-border rounded-xl space-y-1">
                  <span class="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">Horario Original</span>
                  <div class="font-mono text-foreground font-bold">{{ sol.fechaOriginal }}</div>
                  <div class="text-muted-foreground">{{ sol.horarioOriginal }}</div>
                  <div class="text-muted-foreground font-medium text-[10px]">{{ sol.modalidadOriginal }}</div>
                </div>
                <div class="p-3 rounded-xl border space-y-1"
                  [class]="sol.estado === 'APROBADA' 
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-700' 
                    : 'bg-muted/30 border-border'">
                  <span class="text-[10px] font-black uppercase tracking-wider block"
                    [class]="sol.estado === 'APROBADA' ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'">
                    Horario Propuesto
                  </span>
                  <div class="font-mono font-bold"
                    [class]="sol.estado === 'APROBADA' ? 'text-emerald-800 dark:text-emerald-300' : 'text-foreground'">
                    {{ sol.fechaPropuesta }}
                  </div>
                  <div [class]="sol.estado === 'APROBADA' ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'">
                    {{ sol.horarioPropuesto }}
                  </div>
                  <div class="text-[10px] font-medium"
                    [class]="sol.estado === 'APROBADA' ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'">
                    {{ sol.modalidadPropuesta }}
                  </div>
                </div>
              </div>

              <!-- Motivo Académico del Director -->
              <div class="p-3 bg-muted/20 border border-border rounded-xl text-[11px] space-y-1">
                <span class="font-bold text-muted-foreground block">Motivo académico del director:</span>
                <p class="text-foreground italic">"{{ sol.motivo }}"</p>
              </div>

              <!-- Información de Resolución -->
              <div class="p-3 bg-muted/20 border border-border rounded-xl text-[11px] space-y-1.5">
                <div class="flex items-center justify-between">
                  <span class="font-bold text-muted-foreground">Resuelto por:</span>
                  <span class="font-semibold text-foreground">{{ sol.resolutorNombre || sol.resolutorUsuario || 'Sistema' }}</span>
                </div>
                @if (sol.observacionResolucion) {
                  <div>
                    <span class="font-bold text-muted-foreground block">Observación registrada:</span>
                    <p class="text-foreground mt-0.5">"{{ sol.observacionResolucion }}"</p>
                  </div>
                }
              </div>
            </div>

            <div class="flex items-center justify-end gap-2 border-t border-border px-5 py-3 bg-muted/10">
              <button 
                (click)="cerrarModalDetalleHistorial()" 
                class="px-4 py-1.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold cursor-pointer transition-colors">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Toast Notificación -->
      @if (toastMessage()) {
        <div class="app-toast fixed bottom-6 right-6 bg-foreground text-background px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 z-[20000] animate-bounce" role="status" aria-live="polite">
          <i class="pi pi-check-circle text-emerald-400 text-lg"></i>
          <span class="text-xs font-bold">{{ toastMessage() }}</span>
        </div>
      }

    </div>
  `
})
export class AdministracionEvaluacionesComponent {
  public readonly storage = inject(EvaluacionesStorageService);
  private readonly _configuracionService = inject(ConfiguracionEvaluacionesService);
  private readonly _solicitudesService = inject(SolicitudModificacionService);
  private readonly _gateway = inject(UnitepcGatewayService);
  private readonly _campusCarreras = inject(CampusCarrerasService);
  private readonly _route = inject(ActivatedRoute);
  public readonly authService = inject(AuthService);
  private readonly _evaluacionDocenteService = inject(EvaluacionDocenteService);
  public readonly Math = Math;

  public ratioEstudiantesPorVariante: number = 5;
  public examenEnCurso: string = '1ER_PARCIAL';
  public examenesEnCursoSeleccionados = signal<string[]>(['1ER_PARCIAL']);
  public validarCuotasGrupos: boolean = true;
  public validarHabilitacionAlumnos: boolean = true;
  public permitirDirectorEdicionRoles: boolean = true;
  public permitirDirectorSegundaInstancia: boolean = true;
  public readonly mostrarApartadosDelegadosAdmin = false;
  public readonly opcionesExamenEnCurso = [
    { valor: '1ER_PARCIAL', etiqueta: 'Primer Parcial (1er Parcial)', claveCorta: '1P' },
    { valor: '2DO_PARCIAL', etiqueta: 'Segundo Parcial (2do Parcial)', claveCorta: '2P' },
    { valor: 'FINAL', etiqueta: 'Examen Final', claveCorta: 'FINAL' },
    { valor: '2DA_INSTANCIA', etiqueta: 'Segunda Instancia (2da Instancia)', claveCorta: '2DA_INSTANCIA' }
  ];

  public readonly textoExamenesHabilitados = computed(() => {
    const sel = this.examenesEnCursoSeleccionados();
    const nombres = sel.map(val => {
      const op = this.opcionesExamenEnCurso.find(o => o.valor === val);
      return op ? op.etiqueta : val;
    });
    return nombres.length > 0 ? nombres.join(', ') : 'Ninguno';
  });

  public esExamenSeleccionado(valor: string): boolean {
    return this.examenesEnCursoSeleccionados().includes(valor);
  }

  public toggleExamenEnCurso(valor: string): void {
    const actuales = this.examenesEnCursoSeleccionados();
    if (actuales.includes(valor)) {
      if (actuales.length <= 1) {
        this._mostrarToast('Debe existir al menos un periodo evaluativo institucional activo.');
        return;
      }
      const nuevo = actuales.filter(v => v !== valor);
      this.examenesEnCursoSeleccionados.set(nuevo);
      this.examenEnCurso = nuevo.join(',');
    } else {
      const orden = ['1ER_PARCIAL', '2DO_PARCIAL', 'FINAL', '2DA_INSTANCIA'];
      const nuevo = [...actuales, valor].sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
      this.examenesEnCursoSeleccionados.set(nuevo);
      this.examenEnCurso = nuevo.join(',');
    }
  }
  public guardandoConfiguracion = signal<boolean>(false);
  public guardandoAsignacionCarrera = signal<boolean>(false);

  public tabActual = signal<'campus' | 'carreras' | 'usuarios' | 'configuracion' | 'tiempos'>('campus');
  public toastMessage = signal<string | null>(null);
  public sedesCatalogo: BranchOffice[] = [];
  public readonly configuracionesVerificacion = signal<ConfiguracionVerificacion[]>([]);
  public vicerrectores = signal<VicerrectorEdicionRol[]>([]);
  public cargandoVicerrectores = signal<boolean>(false);
  public actualizandoVicerrectorId = signal<number | null>(null);

  // Bandeja de solicitudes de modificación de exámenes
  public solicitudesPendientes = signal<SolicitudModificacionResponse[]>([]);
  public cargandoSolicitudes = signal<boolean>(false);
  public procesandoSolicitudId = signal<string | null>(null);
  public modalRechazoAbierta = signal<boolean>(false);
  public solicitudParaRechazar = signal<SolicitudModificacionResponse | null>(null);
  public observacionRechazo = '';

  public modalAprobacionAbierta = signal<boolean>(false);
  public solicitudParaAprobar = signal<SolicitudModificacionResponse | null>(null);
  public observacionAprobacion = '';

  // Historial de solicitudes procesadas
  public tabBandeja = signal<'pendientes' | 'historial'>('pendientes');
  public solicitudesHistorial = signal<SolicitudModificacionResponse[]>([]);
  public cargandoHistorial = signal<boolean>(false);
  public filtroEstadoHistorial = signal<'TODOS' | 'APROBADA' | 'RECHAZADA'>('TODOS');
  public solicitudDetalleHistorial = signal<SolicitudModificacionResponse | null>(null);
  public modalDetalleHistorialAbierta = signal<boolean>(false);

  public readonly solicitudesHistorialFiltradas = computed(() => {
    const filtro = this.filtroEstadoHistorial();
    const lista = this.solicitudesHistorial();
    if (filtro === 'TODOS') return lista;
    return lista.filter(s => s.estado === filtro);
  });
  public readonly totalAprobadasHistorial = computed(() =>
    this.solicitudesHistorial().filter(s => s.estado === 'APROBADA').length
  );
  public readonly totalRechazadasHistorial = computed(() =>
    this.solicitudesHistorial().filter(s => s.estado === 'RECHAZADA').length
  );

  public readonly totalVicerrectoresHabilitados = computed(() => {
    return this.vicerrectores().filter(v => v.puedeEditarRolesExamen).length;
  });
  public readonly totalVicerrectoresAprobacion = computed(() => {
    return this.vicerrectores().filter(v => v.puedeAprobarSolicitudesRol).length;
  });
  public readonly totalVicerrectoresRatificacion = computed(() => {
    return this.vicerrectores().filter(v => v.puedeModificarRatificacionDocente).length;
  });
  public actualizandoAprobacionVicerrectorId = signal<number | null>(null);
  public actualizandoRatificacionVicerrectorId = signal<number | null>(null);
  public verificacionSedeCodigo = ''; public verificacionSedeNombre = ''; public verificacionCarreraCodigo = ''; public verificacionCarreraNombre = ''; public verificacionHabilitada = false;
  public carrerasVerificacion: Career[] = [];
  public cargandoCarrerasVerificacion = false;
  public errorCarrerasVerificacion: string | null = null;
  public readonly guardandoVerificacion = signal(false);
  public campusCatalogo: CampusCatalogoItem[] = [];
  private carrerasOficialesPorSede = new Map<string, { id: number; nombre: string }[]>();
  private solicitudCarrerasVerificacion = 0;
  public cargandoCatalogo = signal(true);
  public errorCatalogo = signal<string | null>(null);
  private catalogoVersion = signal(0);

  // Firmantes y Autoridades para Evaluación Docente
  public firmantesConfiguracion = signal<FirmanteConfiguracion[]>([]);
  public cargandoFirmantes = signal<boolean>(false);
  public guardandoFirmanteId = signal<number | null>(null);

  constructor() {
    this.listaCampus = [];
    this.listaCarrerasCampus = [];
    this.listaUsuariosEvaluadores = [];

    if (!this.esSoloVicerrector()) {
      this._configuracionService.cargar().subscribe({
        next: configuracion => {
          this.aplicarConfiguracion(configuracion);
        },
        error: () => this._mostrarToast('No se pudo cargar la configuración de evaluaciones. Se utilizará el valor por defecto.')
      });
      this.cargarCatalogoAdministrativo();
      this.cargarConfiguracionVerificacion();
      this.cargarVicerrectoresEdicion();
      this.cargarFirmantesConfiguracion();
    }
    this.cargarSolicitudesPendientes();
    this.cargarHistorialSolicitudes();

    // Soporte para apertura directa desde notificaciones (?tab=3 o ?tab=configuracion)
    this._route.queryParams.subscribe(params => {
      const tab = params['tab'];
      if (tab === '3' || tab === 'configuracion') {
        this.tabActual.set('configuracion');
      } else if (tab === 'campus' || tab === 'carreras' || tab === 'usuarios' || tab === 'tiempos') {
        this.tabActual.set(tab);
      } else if (this.esSoloVicerrector()) {
        this.tabActual.set('configuracion');
      }
    });

    if (this.esSoloVicerrector()) {
      this.tabActual.set('configuracion');
    }
  }

  public esSoloVicerrector(): boolean {
    return this.authService.tieneRol(['VICERRECTOR']) && 
           !this.authService.tieneRol(['ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES']);
  }

  public inicialesNombre(nombre: string): string {
    if (!nombre) return 'VR';
    const partes = nombre.trim().split(/\s+/);
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[1][0]).toUpperCase();
  }

  public cargarVicerrectoresEdicion(): void {
    this.cargandoVicerrectores.set(true);
    this._configuracionService.listarVicerrectoresEdicion().subscribe({
      next: lista => {
        this.vicerrectores.set(lista || []);
        this.cargandoVicerrectores.set(false);
      },
      error: () => {
        this.cargandoVicerrectores.set(false);
        this._mostrarToast('No se pudo cargar la lista de vicerrectores.');
      }
    });
  }

  public togglePermisoVicerrector(vr: VicerrectorEdicionRol): void {
    const nuevoEstado = !vr.puedeEditarRolesExamen;
    this.actualizandoVicerrectorId.set(vr.id);
    this._configuracionService.actualizarPermisoVicerrector(vr.id, nuevoEstado).subscribe({
      next: actualizado => {
        this.actualizandoVicerrectorId.set(null);
        this.vicerrectores.update(list => list.map(item => item.id === vr.id ? actualizado : item));
        this._mostrarToast(`Permiso de edición ${nuevoEstado ? 'HABILITADO' : 'DESHABILITADO'} para ${vr.nombreCompleto}`);
      },
      error: () => {
        this.actualizandoVicerrectorId.set(null);
        this._mostrarToast('Error al actualizar el permiso del vicerrector.');
      }
    });
  }

  public togglePermisoAprobacionVicerrector(vr: VicerrectorEdicionRol): void {
    const nuevoEstado = !vr.puedeAprobarSolicitudesRol;
    this.actualizandoAprobacionVicerrectorId.set(vr.id);
    this._configuracionService.actualizarPermisoAprobacionVicerrector(vr.id, nuevoEstado).subscribe({
      next: actualizado => {
        this.actualizandoAprobacionVicerrectorId.set(null);
        this.vicerrectores.update(list => list.map(item => item.id === vr.id ? actualizado : item));
        this._mostrarToast(`Permiso de aprobación ${nuevoEstado ? 'AUTORIZADO' : 'INHABILITADO'} para ${vr.nombreCompleto}`);
      },
      error: () => {
        this.actualizandoAprobacionVicerrectorId.set(null);
        this._mostrarToast('Error al actualizar el permiso de aprobación del vicerrector.');
      }
    });
  }

  public togglePermisoRatificacionVicerrector(vr: VicerrectorEdicionRol): void {
    const nuevoEstado = !vr.puedeModificarRatificacionDocente;
    this.actualizandoRatificacionVicerrectorId.set(vr.id);
    this._configuracionService.actualizarPermisoRatificacionVicerrector(vr.id, nuevoEstado).subscribe({
      next: actualizado => {
        this.actualizandoRatificacionVicerrectorId.set(null);
        this.vicerrectores.update(list => list.map(item => item.id === vr.id ? actualizado : item));
        this._mostrarToast(`Permiso de ratificación docente ${nuevoEstado ? 'AUTORIZADO' : 'INHABILITADO'} para ${vr.nombreCompleto}`);
      },
      error: () => {
        this.actualizandoRatificacionVicerrectorId.set(null);
        this._mostrarToast('Error al actualizar el permiso de ratificación del vicerrector.');
      }
    });
  }

  public cargarFirmantesConfiguracion(): void {
    this.cargandoFirmantes.set(true);
    this._evaluacionDocenteService.listarFirmantes().subscribe({
      next: lista => {
        this.firmantesConfiguracion.set(lista || []);
        this.cargandoFirmantes.set(false);
      },
      error: () => {
        this.cargandoFirmantes.set(false);
        this._mostrarToast('No se pudo cargar la configuración de firmantes de evaluación docente.');
      }
    });
  }

  public guardarFirmante(f: FirmanteConfiguracion): void {
    this.guardandoFirmanteId.set(f.usuarioId);
    this._evaluacionDocenteService.actualizarFirmante(f.usuarioId, {
      esFirmante: f.esFirmante,
      puedeObservar: f.puedeObservar,
      puedeModificarRatificacion: f.puedeModificarRatificacion,
      tituloFirma: f.tituloFirma || '',
      ordenFirma: f.ordenFirma || 1
    }).subscribe({
      next: actualizado => {
        this.guardandoFirmanteId.set(null);
        this.firmantesConfiguracion.update(list =>
          list.map(item => item.usuarioId === f.usuarioId ? actualizado : item)
        );
        this._mostrarToast(`Configuración de firma guardada para ${f.nombreCompleto}.`);
      },
      error: () => {
        this.guardandoFirmanteId.set(null);
        this._mostrarToast('Error al actualizar la configuración del firmante.');
      }
    });
  }

  public toggleEsFirmante(f: FirmanteConfiguracion): void {
    f.esFirmante = !f.esFirmante;
  }

  public toggleObservarFirmante(f: FirmanteConfiguracion): void {
    f.puedeObservar = !f.puedeObservar;
  }

  public toggleRatificarFirmante(f: FirmanteConfiguracion): void {
    if (f.esSoloVisual) return;
    f.puedeModificarRatificacion = !f.puedeModificarRatificacion;
  }

  public cargarSolicitudesPendientes(): void {
    this.cargandoSolicitudes.set(true);
    this._solicitudesService.obtenerPendientesVicerrector().subscribe({
      next: lista => {
        this.solicitudesPendientes.set(lista || []);
        this.cargandoSolicitudes.set(false);
      },
      error: () => {
        this.cargandoSolicitudes.set(false);
        this._mostrarToast('No se pudieron cargar las solicitudes pendientes.');
      }
    });
  }

  public cargarHistorialSolicitudes(): void {
    this.cargandoHistorial.set(true);
    this._solicitudesService.obtenerHistorialVicerrector().subscribe({
      next: lista => {
        this.solicitudesHistorial.set(lista || []);
        this.cargandoHistorial.set(false);
      },
      error: () => {
        this.cargandoHistorial.set(false);
        this._mostrarToast('No se pudo cargar el historial de solicitudes procesadas.');
      }
    });
  }

  public refrescarBandeja(): void {
    if (this.tabBandeja() === 'pendientes') {
      this.cargarSolicitudesPendientes();
    } else {
      this.cargarHistorialSolicitudes();
    }
  }

  public verDetalleHistorial(sol: SolicitudModificacionResponse): void {
    this.solicitudDetalleHistorial.set(sol);
    this.modalDetalleHistorialAbierta.set(true);
  }

  public cerrarModalDetalleHistorial(): void {
    this.modalDetalleHistorialAbierta.set(false);
    this.solicitudDetalleHistorial.set(null);
  }

  public abrirModalAprobacion(sol: SolicitudModificacionResponse): void {
    this.solicitudParaAprobar.set(sol);
    this.observacionAprobacion = '';
    this.modalAprobacionAbierta.set(true);
  }

  public cerrarModalAprobacion(): void {
    this.modalAprobacionAbierta.set(false);
    this.solicitudParaAprobar.set(null);
    this.observacionAprobacion = '';
  }

  public confirmarAprobacion(): void {
    const sol = this.solicitudParaAprobar();
    if (!sol) return;

    this.procesandoSolicitudId.set(sol.id);
    this._solicitudesService.resolverSolicitud(sol.id, {
      aprobado: true,
      observacion: this.observacionAprobacion.trim() || undefined
    }).subscribe({
      next: () => {
        this.procesandoSolicitudId.set(null);
        this.solicitudesPendientes.update(list => list.filter(item => item.id !== sol.id));
        this.cargarHistorialSolicitudes();
        this.cerrarModalAprobacion();
        this._mostrarToast(`Solicitud APROBADA con éxito para ${sol.materiaNombre}. El rol de examen fue actualizado.`);
      },
      error: (err) => {
        this.procesandoSolicitudId.set(null);
        const msg = err?.error?.message || 'Error al aprobar la solicitud.';
        this._mostrarToast(msg);
      }
    });
  }

  public abrirModalRechazo(sol: SolicitudModificacionResponse): void {
    this.solicitudParaRechazar.set(sol);
    this.observacionRechazo = '';
    this.modalRechazoAbierta.set(true);
  }

  public cerrarModalRechazo(): void {
    this.modalRechazoAbierta.set(false);
    this.solicitudParaRechazar.set(null);
    this.observacionRechazo = '';
  }

  public confirmarRechazo(): void {
    const sol = this.solicitudParaRechazar();
    if (!sol) return;

    this.procesandoSolicitudId.set(sol.id);
    this._solicitudesService.resolverSolicitud(sol.id, {
      aprobado: false,
      observacion: this.observacionRechazo.trim() || undefined
    }).subscribe({
      next: () => {
        this.procesandoSolicitudId.set(null);
        this.solicitudesPendientes.update(list => list.filter(item => item.id !== sol.id));
        this.cargarHistorialSolicitudes();
        this.cerrarModalRechazo();
        this._mostrarToast(`Solicitud RECHAZADA para ${sol.materiaNombre}.`);
      },
      error: (err) => {
        this.procesandoSolicitudId.set(null);
        const msg = err?.error?.message || 'Error al rechazar la solicitud.';
        this._mostrarToast(msg);
      }
    });
  }

  private cargarConfiguracionVerificacion(): void {
    this._configuracionService.listarVerificacion().subscribe({ next: reglas => this.configuracionesVerificacion.set(reglas), error: () => this._mostrarToast('No se pudieron cargar las reglas de verificación.') });
  }

  public actualizarNombreSedeVerificacion(): void {
    this.verificacionSedeNombre = this.sedesCatalogo.find(sede => sede.code === this.verificacionSedeCodigo)?.name || this.verificacionSedeCodigo;
  }

  public cambiarSedeVerificacion(codigo: string): void {
    this.verificacionSedeCodigo = codigo || '';
    this.actualizarNombreSedeVerificacion();
    this.verificacionCarreraCodigo = '';
    this.verificacionCarreraNombre = '';
    this.carrerasVerificacion = [];
    this.errorCarrerasVerificacion = null;
    const solicitud = ++this.solicitudCarrerasVerificacion;
    if (!this.verificacionSedeCodigo) {
      this.cargandoCarrerasVerificacion = false;
      return;
    }

    this.cargandoCarrerasVerificacion = true;
    this._gateway.getCareers(this.verificacionSedeCodigo).subscribe({
      next: carreras => {
        if (solicitud !== this.solicitudCarrerasVerificacion) return;
        this.carrerasVerificacion = carreras || [];
        this.cargandoCarrerasVerificacion = false;
        if (!this.carrerasVerificacion.length) this.errorCarrerasVerificacion = 'SEA no devolvió carreras para esta sede. Puedes configurar toda la sede mientras se revisa el catálogo.';
      },
      error: () => {
        if (solicitud !== this.solicitudCarrerasVerificacion) return;
        this.carrerasVerificacion = [];
        this.cargandoCarrerasVerificacion = false;
        this.errorCarrerasVerificacion = 'No se pudieron cargar las carreras de esta sede desde SEA. Intenta seleccionar nuevamente la sede.';
      }
    });
  }

  public actualizarNombreCarreraVerificacion(): void {
    this.verificacionCarreraNombre = this.carrerasVerificacion.find(carrera => carrera.careerCode === this.verificacionCarreraCodigo)?.careerName || '';
  }

  public guardarReglaVerificacion(): void {
    this.actualizarNombreSedeVerificacion(); this.guardandoVerificacion.set(true);
    this._configuracionService.guardarVerificacion({ sedeCodigo: this.verificacionSedeCodigo, sedeNombre: this.verificacionSedeNombre, carreraCodigo: this.verificacionCarreraCodigo || undefined, carreraNombre: this.verificacionCarreraNombre || undefined, habilitada: this.verificacionHabilitada }).subscribe({ next: reglas => { this.configuracionesVerificacion.set(reglas); this.guardandoVerificacion.set(false); this._mostrarToast('Regla de verificación guardada correctamente.'); }, error: () => { this.guardandoVerificacion.set(false); this._mostrarToast('No se pudo guardar la regla de verificación.'); } });
  }

  public cambiarEstadoReglaVerificacion(regla: ConfiguracionVerificacion): void {
    const habilitada = !regla.habilitada;
    this.guardandoVerificacion.set(true);
    this._configuracionService.guardarVerificacion({
      sedeCodigo: regla.sedeCodigo,
      sedeNombre: regla.sedeNombre,
      carreraCodigo: regla.carreraCodigo || undefined,
      carreraNombre: regla.carreraNombre || undefined,
      habilitada
    }).subscribe({
      next: reglas => {
        this.configuracionesVerificacion.set(reglas);
        this.guardandoVerificacion.set(false);
        if (this.verificacionSedeCodigo === regla.sedeCodigo && (this.verificacionCarreraCodigo || '') === (regla.carreraCodigo || '')) {
          this.verificacionHabilitada = habilitada;
        }
        this._mostrarToast(habilitada ? 'Regla de verificación reactivada.' : 'Regla deshabilitada; se conserva en el listado.');
      },
      error: () => {
        this.guardandoVerificacion.set(false);
        this._mostrarToast('No se pudo cambiar el estado de la regla de verificación.');
      }
    });
  }

  // TAB 1: Campus por Sede
  public filtroSedeCampus = 'Todos';
  public listaCampus: CampusItem[] = [
    { id: 1, nombre: 'COLONIAL', sede: 'Cochabamba', direccion: 'Av. Heroínas esq. Ayacucho', correos: ['evaluaciones.cochabamba@unitepc.edu.bo'], carrerasCount: 15, activo: true },
    { id: 2, nombre: 'JUAN PABLO II', sede: 'Cochabamba', direccion: 'Campus Juan Pablo II', correos: ['evaluaciones.juanpablo@unitepc.edu.bo'], carrerasCount: 8, activo: true },
    { id: 3, nombre: 'FLORIDA NORTE', sede: 'Cochabamba', direccion: 'Zona Norte', correos: ['evaluaciones.florida@unitepc.edu.bo'], carrerasCount: 3, activo: true },
    { id: 4, nombre: 'Campus Cobija', sede: 'Cobija', direccion: 'Campus Principal en Pando', correos: ['evaluaciones.cobija@unitepc.edu.bo'], carrerasCount: 5, activo: true },
    { id: 5, nombre: 'Campus El Alto', sede: 'El Alto', direccion: 'Campus Principal en La Paz', correos: ['evaluaciones.elalto@unitepc.edu.bo', 'evaluaciones.lapaz@unitepc.edu.bo'], carrerasCount: 20, activo: true },
    { id: 6, nombre: 'Campus Miragavina', sede: 'Cochabamba', direccion: 'Campus Principal en Cochabamba', correos: ['evaluaciones.miragavina@unitepc.edu.bo'], carrerasCount: 6, activo: true },
    { id: 7, nombre: 'Campus La Paz', sede: 'La Paz', direccion: 'Campus Principal en La Paz', correos: ['evaluaciones.lapaz@unitepc.edu.bo'], carrerasCount: 14, activo: true },
    { id: 8, nombre: 'Campus Puerto Quijarro', sede: 'Puerto Quijarro', direccion: 'Campus Principal en Santa Cruz', correos: ['evaluaciones.puertoquijarro@unitepc.edu.bo'], carrerasCount: 16, activo: true },
    { id: 9, nombre: 'Campus Santa Cruz', sede: 'Santa Cruz', direccion: 'Campus Principal en Santa Cruz', correos: ['evaluaciones.santacruz@unitepc.edu.bo'], carrerasCount: 10, activo: true },
    { id: 10, nombre: 'Campus Guayaramerin', sede: 'Guayaramerin', direccion: 'Campus Principal en Beni', correos: ['evaluaciones.guayaramerin@unitepc.edu.bo'], carrerasCount: 5, activo: true }
  ];

  public dialogCampus = signal<boolean>(false);
  public campusEditando = signal<CampusItem | null>(null);
  public formCampusCatalogoKey = '';
  public formCampusNombre = '';
  public formCampusSede = 'Cochabamba';
  public formCampusDireccion = '';

  // TAB 2: Carreras por Campus
  public filtroCampusCarreras = 'Todos';
  public listaCarrerasCampus: CarreraCampusItem[] = [
    {
      id: 1,
      campus: 'Campus Cobija',
      carreras: [
        { id: 101, nombre: 'COMPLEMENTARIA CONTADURÍA PÚBLICA' },
        { id: 102, nombre: 'LICENCIATURA EN DERECHO' },
        { id: 103, nombre: 'LICENCIATURA EN MEDICINA VETERINARIA Y ZOOTECNIA' },
        { id: 104, nombre: 'LICENCIATURA EN BIOQUÍMICA Y FARMACIA' },
        { id: 105, nombre: 'LICENCIATURA EN MEDICINA' }
      ]
    },
    {
      id: 2,
      campus: 'Campus El Alto',
      carreras: [
        { id: 201, nombre: 'COMPLEMENTARIA CONTADURÍA PÚBLICA' },
        { id: 202, nombre: 'COMPLEMENTARIA EN ADMINISTRACIÓN DE EMPRESAS' },
        { id: 203, nombre: 'COMPLEMENTARIA INGENIERÍA COMERCIAL' },
        { id: 204, nombre: 'LICENCIATURA EN COMUNICACIÓN SOCIAL' },
        { id: 205, nombre: 'LICENCIATURA EN DERECHO' },
        { id: 206, nombre: 'LICENCIATURA EN INGENIERÍA ELECTRÓNICA' },
        { id: 207, nombre: 'LICENCIATURA EN INGENIERÍA DE SONIDO' },
        { id: 208, nombre: 'LICENCIATURA EN INGENIERÍA DE SISTEMAS' },
        { id: 209, nombre: 'LICENCIATURA EN INGENIERÍA BIOMÉDICA' },
        { id: 210, nombre: 'LICENCIATURA EN MEDICINA' }
      ]
    },
    {
      id: 3,
      campus: 'COLONIAL',
      carreras: [
        { id: 301, nombre: 'COMPLEMENTARIA CONTADURÍA PÚBLICA' },
        { id: 302, nombre: 'LICENCIATURA EN ADMINISTRACIÓN DE EMPRESAS' },
        { id: 303, nombre: 'LICENCIATURA EN INGENIERÍA COMERCIAL' },
        { id: 304, nombre: 'LICENCIATURA EN DERECHO' },
        { id: 305, nombre: 'LICENCIATURA EN INGENIERÍA DE SISTEMAS' },
        { id: 306, nombre: 'LICENCIATURA EN MEDICINA' }
      ]
    },
    {
      id: 4,
      campus: 'FLORIDA NORTE',
      carreras: [
        { id: 401, nombre: 'LICENCIATURA EN BIOQUÍMICA Y FARMACIA' },
        { id: 402, nombre: 'LICENCIATURA EN FISIOTERAPIA Y KINESIOLOGÍA' },
        { id: 403, nombre: 'LICENCIATURA EN MEDICINA' }
      ]
    },
    {
      id: 5,
      campus: 'JUAN PABLO II',
      carreras: [
        { id: 501, nombre: 'LICENCIATURA EN COMUNICACIÓN SOCIAL' },
        { id: 502, nombre: 'LICENCIATURA EN ARTE Y ESCULTURA' },
        { id: 503, nombre: 'LICENCIATURA EN INGENIERÍA ELECTRÓNICA' },
        { id: 504, nombre: 'LICENCIATURA EN INGENIERÍA DE SONIDO' },
        { id: 505, nombre: 'LICENCIATURA EN INGENIERÍA DE SISTEMAS' }
      ]
    }
  ];

  public dialogAsignarCarrera = signal<boolean>(false);
  public formAsignarCampus = 'COLONIAL';
  public carrerasSeleccionadasCampus = new Set<number>();
  public cargandoCarrerasParaCampus = signal<boolean>(false);
  public formAsignarCarreraCodigo = '';

  // TAB 3: Usuarios Evaluadores
  public filtroCampusUsuarios = 'Todos';
  public listaUsuariosEvaluadores: UsuarioEvaluadorItem[] = [
    { id: 1, nombre: 'LORENA VARGAS', email: 'lorena.vargas@unitepc.edu.bo', campus: ['Campus Miragavina'], carreras: ['LICENCIATURA EN CONTADURÍA PÚBLICA', 'LICENCIATURA EN ADM'], activo: true },
    { id: 2, nombre: 'LUCIEL TORREZ', email: 'luciel_miki@unitepc.edu.bo', campus: ['FLORIDA NORTE'], carreras: ['LICENCIATURA EN BIOQUÍMICA Y FARMACIA', 'LICENCIATURA EN ENFERMERÍA'], activo: true },
    { id: 3, nombre: 'YASMIL ANGULO', email: 'kayssmil.angulo.torres@gmail.com', campus: ['COLONIAL'], carreras: ['COMPLEMENTARIA CONTADURÍA PÚBLICA'], activo: true },
    { id: 4, nombre: 'SELENA PATZI', email: 'selena.patzi@unitepc.edu.bo', campus: ['JUAN PABLO II'], carreras: ['LICENCIATURA EN COMUNICACIÓN SOCIAL', 'LICENCIATURA EN ARTE Y ES'], activo: false },
    { id: 5, nombre: 'CLARIBEL RODRIGUEZ', email: 'claribel.rodriguez@unitepc.edu.bo', campus: ['COLONIAL'], carreras: ['COMPLEMENTARIA CONTADURÍA PÚBLICA'], activo: false },
    { id: 6, nombre: 'Omar Fernandez Romero', email: 'ofernandez_u10@unitepc.edu.bo', campus: ['Campus El Alto'], carreras: ['COMPLEMENTARIA CONTADURÍA PÚBLICA'], activo: false },
    { id: 7, nombre: 'Elmer Velasco Mejia', email: 'evelasco_mirai@unitepc.edu.bo', campus: ['Campus El Alto'], carreras: ['COMPLEMENTARIA CONTADURÍA PÚBLICA'], activo: true },
    { id: 8, nombre: 'Fernando Ponce', email: 'fernandoponce@unitepc.edu.bo', campus: ['Campus Guayaramerin'], carreras: ['LICENCIATURA EN INGENIERÍA COMERCIAL'], activo: true },
    { id: 9, nombre: 'MARCIAL LAKA', email: 'mlaka_evaluaciones@unitepc.edu.bo', campus: ['Campus Puerto Quijarro'], carreras: ['COMPLEMENTARIA CONTADURÍA PÚBLICA'], activo: true },
    { id: 10, nombre: 'JOSÉ ANTONIO LLUSCO', email: 'jose.hurtado@unitepc.edu.bo', campus: ['Campus Cobija'], carreras: ['LICENCIATURA EN DERECHO'], activo: false }
  ];

  public dialogUsuario = signal<boolean>(false);
  public usuarioEditando = signal<UsuarioEvaluadorItem | null>(null);
  public formUsuarioNombre = '';
  public formUsuarioEmail = '';
  public formUsuarioCampus = 'COLONIAL';

  // TAB 4: Configuración de Exámenes
  public nivelConfig = signal<'nacional' | 'sede' | 'carrera'>('nacional');
  public configSede = 'Cochabamba';
  public configCarrera = 'Ingeniería de Sistemas';
  public typstFormatoHoja = 'Oficio (Folio UNITEPC)';
  public typstFuente = 'Times New Roman';
  public typstTamanoFuente = 11;
  public typstLeading = '0.8em (línea) · 1.2em (pregunta)';

  public parcialesConfig = signal<ParcialConfig[]>([
    {
      nombre: '1º Parcial',
      totalPreguntas: 30,
      distribucion: { facil: 7, medio: 16, dificil: 7 },
      bancoTotal: 60,
      bancoDistribucion: { facil: 15, medio: 30, dificil: 15 },
      bancoGrupos: { g1: 15, g2: 30, g3: 15 },
      cuotaHabilitacion: 0
    },
    {
      nombre: '2º Parcial',
      totalPreguntas: 30,
      distribucion: { facil: 7, medio: 16, dificil: 7 },
      bancoTotal: 60,
      bancoDistribucion: { facil: 15, medio: 30, dificil: 15 },
      bancoGrupos: { g1: 15, g2: 30, g3: 15 },
      cuotaHabilitacion: 0
    },
    {
      nombre: 'Examen Final',
      totalPreguntas: 60,
      distribucion: { facil: 15, medio: 30, dificil: 15 },
      bancoTotal: 120,
      bancoDistribucion: { facil: 30, medio: 60, dificil: 30 },
      bancoGrupos: { g1: 30, g2: 60, g3: 30 },
      cuotaHabilitacion: 0
    },
    {
      nombre: '2da Instancia',
      totalPreguntas: 50,
      distribucion: { facil: 10, medio: 25, dificil: 15 },
      bancoTotal: 100,
      bancoDistribucion: { facil: 20, medio: 50, dificil: 30 },
      bancoGrupos: { g1: 25, g2: 50, g3: 25 },
      cuotaHabilitacion: 0
    }
  ]);

  public gestionTiempos = '2/2026';
  public tiempoMinutosAntesEntrega = 15;
  public tiempoHorasAntesGeneracion = 144;
  public tiempoHorasPostPatron = 8;
  public tiempoHorasAntesLista = 24;
  public tiempoHorasCandado72 = 72;
  public tiempoMinutosMinimosDevolucion = 45;
  public cuentaRegresivaInicioVirtualSegundos = 15;
  public duracionExamenVirtualMinutos = 45;

  private aplicarConfiguracion(configuracion: ConfiguracionEvaluaciones): void {
    this.ratioEstudiantesPorVariante = configuracion.ratioEstudiantesPorVariante;
    this.examenEnCurso = configuracion.examenEnCurso || '1ER_PARCIAL';
    const lista = this._configuracionService.obtenerExamenesEnCurso(this.examenEnCurso);
    this.examenesEnCursoSeleccionados.set(lista);
    this.validarCuotasGrupos = configuracion.validarCuotasGrupos ?? true;
    this.validarHabilitacionAlumnos = configuracion.validarHabilitacionAlumnos ?? true;
    this.permitirDirectorEdicionRoles = configuracion.permitirDirectorEdicionRoles ?? true;
    this.permitirDirectorSegundaInstancia = configuracion.permitirDirectorSegundaInstancia ?? true;
    this.duracionExamenVirtualMinutos = configuracion.duracionExamenVirtualMinutos || 45;
    this.cuentaRegresivaInicioVirtualSegundos = configuracion.cuentaRegresivaInicioVirtualSegundos ?? 15;
    this.typstFormatoHoja = configuracion.formatoHoja;
    this.typstFuente = configuracion.tipoLetra;
    this.typstTamanoFuente = configuracion.tamanoLetraPt;
    this.typstLeading = configuracion.espaciadoLeading;
    this.tiempoMinutosAntesEntrega = configuracion.minutosAntesEntrega ?? 15;
    this.tiempoHorasAntesGeneracion = configuracion.horasAntesGeneracion ?? 144;
    this.tiempoHorasPostPatron = configuracion.horasPostPatron ?? 8;
    this.tiempoHorasAntesLista = configuracion.horasAntesLista ?? 24;
    this.tiempoHorasCandado72 = configuracion.horasCandado72 ?? 72;
    this.tiempoMinutosMinimosDevolucion = configuracion.minutosMinimosDevolucion ?? 45;
    const estructura = configuracion.estructuraPreguntas || {};
    const claves = ['1P', '2P', 'FINAL', '2DA_INSTANCIA'];
    this.parcialesConfig.update(actuales => actuales.map((actual, indice) => {
      const valor = estructura[claves[indice]];
      if (!valor) return actual;
      return {
        ...actual,
        totalPreguntas: valor.totalPreguntas ?? actual.totalPreguntas,
        distribucion: {
          facil: valor.facil ?? actual.distribucion.facil,
          medio: valor.medio ?? actual.distribucion.medio,
          dificil: valor.dificil ?? actual.distribucion.dificil
        },
        bancoTotal: valor.bancoTotal ?? actual.bancoTotal,
        bancoDistribucion: {
          facil: valor.bancoFacil ?? actual.bancoDistribucion.facil,
          medio: valor.bancoMedio ?? actual.bancoDistribucion.medio,
          dificil: valor.bancoDificil ?? actual.bancoDistribucion.dificil
        },
        bancoGrupos: {
          g1: valor.bancoG1 ?? actual.bancoGrupos.g1,
          g2: valor.bancoG2 ?? actual.bancoGrupos.g2,
          g3: valor.bancoG3 ?? actual.bancoGrupos.g3
        },
        cuotaHabilitacion: valor.cuotaHabilitacion ?? actual.cuotaHabilitacion ?? 0
      };
    }));
  }

  private estructuraParaGuardar(): Record<string, any> {
    const claves = ['1P', '2P', 'FINAL', '2DA_INSTANCIA'];
    return Object.fromEntries(this.parcialesConfig().map((parcial, indice) => [claves[indice], {
      totalPreguntas: Number(parcial.totalPreguntas) || 0,
      facil: Number(parcial.distribucion.facil) || 0,
      medio: Number(parcial.distribucion.medio) || 0,
      dificil: Number(parcial.distribucion.dificil) || 0,
      bancoTotal: Number(parcial.bancoTotal) || 0,
      bancoFacil: Number(parcial.bancoDistribucion.facil) || 0,
      bancoMedio: Number(parcial.bancoDistribucion.medio) || 0,
      bancoDificil: Number(parcial.bancoDistribucion.dificil) || 0,
      bancoG1: Number(parcial.bancoGrupos.g1) || 0,
      bancoG2: Number(parcial.bancoGrupos.g2) || 0,
      bancoG3: Number(parcial.bancoGrupos.g3) || 0,
      cuotaHabilitacion: Number(parcial.cuotaHabilitacion) || 0
    }]));
  }

  // Filtros computados
  public campusFiltrados = computed(() => {
    this.catalogoVersion();
    if (this.filtroSedeCampus === 'Todos') return this.listaCampus;
    return this.listaCampus.filter(c => c.sede === this.filtroSedeCampus);
  });

  public carrerasPorCampusFiltradas = computed(() => {
    this.catalogoVersion();
    if (this.filtroCampusCarreras === 'Todos') return this.listaCarrerasCampus;
    return this.listaCarrerasCampus.filter(row => row.campus === this.filtroCampusCarreras);
  });

  public usuariosEvaluadoresFiltrados = computed(() => {
    this.catalogoVersion();
    if (this.filtroCampusUsuarios === 'Todos') return this.listaUsuariosEvaluadores;
    return this.listaUsuariosEvaluadores.filter(u => u.campus.includes(this.filtroCampusUsuarios));
  });

  public campusSeleccionadoParaCarrera(): CampusItem | null {
    return this.listaCampus.find(item => item.nombre === this.formAsignarCampus) || null;
  }

  public carrerasDisponiblesParaCampus(): { id: number; nombre: string }[] {
    this.catalogoVersion();
    const campus = this.campusSeleccionadoParaCarrera();
    return campus?.sedeCodigo ? this.carrerasOficialesPorSede.get(campus.sedeCodigo) || [] : [];
  }

  public cambioCampusAsignarCarrera(): void {
    this.formAsignarCarreraCodigo = '';
    this.cargarCarrerasParaCampus();
  }

  public toggleCarreraParaCampus(carrera: { id: number; nombre: string }, event: Event): void {
    const marcada = (event.target as HTMLInputElement).checked;
    const seleccionadas = new Set(this.carrerasSeleccionadasCampus);
    if (marcada) seleccionadas.add(carrera.id); else seleccionadas.delete(carrera.id);
    this.carrerasSeleccionadasCampus = seleccionadas;
    this.catalogoVersion.update(value => value + 1);
  }

  private cargarCarrerasParaCampus(): void {
    const campus = this.campusSeleccionadoParaCarrera();
    const fila = this.listaCarrerasCampus.find(item => this.mismoCampus(item, campus));
    const carrerasDisponibles = this.carrerasDisponiblesParaCampus();
    const codigosAsignados = new Set((fila?.carreras || []).map(carrera => this.codigoCarreraVisible(carrera.nombre)));
    this.carrerasSeleccionadasCampus = new Set(
      carrerasDisponibles
        .filter(carrera => codigosAsignados.has(this.codigoCarreraVisible(carrera.nombre)))
        .map(carrera => carrera.id)
    );

    if (!campus?.sedeCodigo || carrerasDisponibles.length) {
      this.cargandoCarrerasParaCampus.set(false);
      this.catalogoVersion.update(value => value + 1);
      return;
    }

    this.cargandoCarrerasParaCampus.set(true);
    this._gateway.getCareers(campus.sedeCodigo).pipe(catchError(() => of([] as Career[]))).subscribe(carreras => {
      const carrerasOficiales = carreras.map(carrera => ({ id: this.identificadorCarrera(carrera), nombre: `${carrera.careerCode} · ${carrera.careerName}` }));
      if (this.formAsignarCampus === campus.nombre) this.carrerasOficialesPorSede.set(campus.sedeCodigo!, carrerasOficiales);
      this.cargandoCarrerasParaCampus.set(false);
      this.catalogoVersion.update(value => value + 1);
    });
  }

  private mismoCampus(item: CarreraCampusItem, campus: CampusItem | null): boolean {
    if (!campus) return false;
    return (item.sedeCodigo === campus.sedeCodigo && !!item.campusCodigo && !!campus.campusCodigo && item.campusCodigo === campus.campusCodigo)
      || (item.sedeCodigo === campus.sedeCodigo && item.campus === campus.nombre);
  }

  private cargarCatalogoAdministrativo(): void {
    this.cargandoCatalogo.set(true);
    this.errorCatalogo.set(null);
    // Los campus y sus sedes se toman del catálogo institucional de SEA.
    this._gateway.getBranchOffices().pipe(
      switchMap(sedes => {
        this.sedesCatalogo = sedes || [];
        if (!this.sedesCatalogo.length) return of([] as CampusCatalogoItem[]);
        return forkJoin(this.sedesCatalogo.map(sede => this._gateway.getCampuses(sede.branchOfficeId).pipe(
          map(campuses => (campuses || []).map(campus => ({
            key: this.claveCampusCatalogo(sede, campus), campus, sede
          }))),
          catchError(() => of([] as CampusCatalogoItem[]))
        ))).pipe(map(grupos => grupos.flat()));
      })
    ).subscribe({
      next: campusCatalogo => {
        this.campusCatalogo = campusCatalogo;
        this.carrerasOficialesPorSede.clear();
        const campusConfigurados = new Map(this.listaCampus.map(item => [
          `${item.sedeCodigo || item.sede}|${item.campusId || item.campusCodigo || item.nombre}`,
          item
        ]));
        const campusItems: CampusItem[] = campusCatalogo.map((item, indice) => {
          const codigo = item.campus.code || item.campus.name;
          const existente = campusConfigurados.get(`${item.sede.code}|${item.campus.campusId || codigo}`)
            || campusConfigurados.get(`${item.sede.name}|${item.campus.campusId || codigo}`);
          return {
            id: existente?.id || indice + 1,
            nombre: item.campus.name,
            sede: item.sede.name,
            sedeCodigo: item.sede.code,
            campusCodigo: codigo,
            campusId: item.campus.campusId,
            direccion: existente?.direccion || '',
            correos: [...(existente?.correos || [])],
            carrerasCount: existente?.carrerasCount || 0,
            activo: existente?.activo ?? true
          };
        });
        this.listaCampus = campusItems;
        this.listaCarrerasCampus = campusItems.map(item => ({
          id: item.id,
          campus: item.nombre,
          sede: item.sede,
          sedeCodigo: item.sedeCodigo,
          campusCodigo: item.campusCodigo,
          carreras: []
        }));
        const consultasCarreras = campusItems.map(item => this._campusCarreras.listarRemoto({
          sedeCodigo: item.sedeCodigo,
          campusId: item.campusId,
          campusCodigo: item.campusCodigo,
          campusNombre: item.nombre
        }).pipe(catchError(() => of([]))));
        forkJoin(consultasCarreras).subscribe(asignaciones => {
          this.listaCarrerasCampus = campusItems.map((item, indice) => ({
            id: item.id,
            campus: item.nombre,
            sede: item.sede,
            sedeCodigo: item.sedeCodigo,
            campusCodigo: item.campusCodigo,
            carreras: asignaciones[indice].map((carrera, carreraIndice) => ({
              id: carreraIndice + 1,
              nombre: `${carrera.codigo} · ${this.nombreCarreraVisible(carrera.codigo, carrera.nombre)}`
            }))
          }));
          this.listaCampus = campusItems.map((item, indice) => ({
            ...item,
            carrerasCount: asignaciones[indice].length
          }));
          this.catalogoVersion.update(value => value + 1);
        });
        this.listaUsuariosEvaluadores = [];
        if (!this.listaCampus.some(item => item.nombre === this.formAsignarCampus)) this.formAsignarCampus = this.listaCampus[0]?.nombre || '';
        this.cargandoCatalogo.set(false);
        this.catalogoVersion.update(value => value + 1);
      },
      error: () => {
        this.sedesCatalogo = [];
        this.campusCatalogo = [];
        this.listaCampus = [];
        this.listaCarrerasCampus = [];
        this.listaUsuariosEvaluadores = [];
        this.cargandoCatalogo.set(false);
        this.errorCatalogo.set('No se pudo consultar el catálogo de sedes oficial desde SEA.');
      }
    });
  }

  private claveCampusCatalogo(sede: BranchOffice, campus: Campus): string {
    return `${sede.code}|${campus.campusId || campus.code || campus.name}`;
  }

  public descargarPlantillaCampus(): void {
    const filas = [
      ['SEDE_CODIGO', 'SEDE_NOMBRE', 'CAMPUS_CODIGO', 'CAMPUS_NOMBRE', 'DIRECCION', 'CORREOS', 'ESTADO'],
      ['CBA', 'Cochabamba', 'COL', 'COLONIAL', 'Dirección del campus', 'evaluaciones@unitepc.edu.bo', 'HABILITADO']
    ];
    const instrucciones = [['PLANTILLA DE CAMPUS POR SEDE'], ['Use códigos oficiales de SEA en SEDE_CODIGO.'], ['CORREOS puede contener varios correos separados por punto y coma.'], ['ESTADO acepta HABILITADO o DESHABILITADO.']];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), 'CAMPUS');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(instrucciones), 'INSTRUCCIONES');
    XLSX.writeFile(libro, 'plantilla_campus_por_sede.xlsx');
  }

  public descargarPlantillaCarrerasCampus(): void {
    const filas = [
      ['SEDE_CODIGO', 'CAMPUS_CODIGO', 'CAMPUS_NOMBRE', 'CARRERA_CODIGO', 'CARRERA_NOMBRE', 'ESTADO'],
      ['CBA', 'COL', 'COLONIAL', 'SIS', 'Ingeniería de Sistemas', 'HABILITADO']
    ];
    const instrucciones = [['PLANTILLA DE CARRERAS POR CAMPUS'], ['La carrera debe pertenecer a la sede indicada.'], ['Use códigos oficiales de SEA; no escriba una carrera de otra sede.'], ['ESTADO acepta HABILITADO o DESHABILITADO.']];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), 'CARRERAS_CAMPUS');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(instrucciones), 'INSTRUCCIONES');
    XLSX.writeFile(libro, 'plantilla_carreras_por_campus.xlsx');
  }

  public async importarCampus(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;
    try {
      const filas = this.leerFilasExcel(await archivo.arrayBuffer());
      let procesadas = 0;
      filas.forEach(fila => {
        const sede = this.buscarSede(this.valorFila(fila, 'SEDE_CODIGO', 'SEDE', 'SEDE_NOMBRE'));
        const nombre = this.valorFila(fila, 'CAMPUS_NOMBRE', 'CAMPUS', 'NOMBRE_CAMPUS');
        if (!sede || !nombre) return;
        const codigo = this.valorFila(fila, 'CAMPUS_CODIGO', 'CODIGO_CAMPUS') || nombre;
        const existente = this.listaCampus.find(item => item.sedeCodigo === sede.code && (item.campusCodigo === codigo || item.nombre.toUpperCase() === nombre.toUpperCase()));
        const datos: CampusItem = { id: existente?.id || Date.now() + procesadas, nombre, sede: sede.name, sedeCodigo: sede.code, campusCodigo: codigo, direccion: this.valorFila(fila, 'DIRECCION', 'UBICACION'), correos: this.valorFila(fila, 'CORREOS', 'CORREOS_EVALUACIONES').split(/[;,]/).map(v => v.trim()).filter(Boolean), carrerasCount: existente?.carrerasCount || 0, activo: !['NO', 'INACTIVO', 'DESHABILITADO', '0'].includes(this.valorFila(fila, 'ESTADO').toUpperCase()) };
        if (existente) Object.assign(existente, datos); else this.listaCampus.push(datos);
        if (!this.listaCarrerasCampus.some(item => item.campus === nombre)) this.listaCarrerasCampus.push({ id: Date.now() + procesadas, campus: nombre, sede: sede.name, sedeCodigo: sede.code, campusCodigo: codigo, carreras: [] });
        procesadas++;
      });
      this.catalogoVersion.update(value => value + 1);
      this._mostrarToast(`${procesadas} campus importados o actualizados.`);
    } catch { this._mostrarToast('No se pudo leer el Excel de campus. Revisa la plantilla oficial.'); }
    input.value = '';
  }

  public async importarCarrerasCampus(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;
    try {
      const filas = this.leerFilasExcel(await archivo.arrayBuffer());
      let procesadas = 0;
      let rechazadas = 0;
      filas.forEach(fila => {
        const sede = this.buscarSede(this.valorFila(fila, 'SEDE_CODIGO', 'SEDE', 'SEDE_NOMBRE'));
        const campusCodigo = this.valorFila(fila, 'CAMPUS_CODIGO', 'CODIGO_CAMPUS');
        const campusNombre = this.valorFila(fila, 'CAMPUS_NOMBRE', 'CAMPUS');
        const carreraCodigo = this.valorFila(fila, 'CARRERA_CODIGO', 'CODIGO_CARRERA');
        const carreraNombre = this.valorFila(fila, 'CARRERA_NOMBRE', 'CARRERA');
        const campus = this.listaCampus.find(item => (!campusCodigo || item.campusCodigo === campusCodigo) && (!campusNombre || item.nombre.toUpperCase() === campusNombre.toUpperCase()) && (!sede || item.sedeCodigo === sede.code));
        if (!sede || !campus || !carreraCodigo || !carreraNombre) { rechazadas++; return; }
        const filaCarreras = this.listaCarrerasCampus.find(item => item.campus === campus.nombre);
        if (!filaCarreras) { rechazadas++; return; }
        const carreraSede = (this.listaCarrerasCampus.find(item => item.sedeCodigo === sede.code)?.carreras || []).find(item => item.nombre.startsWith(`${carreraCodigo} ·`) || item.nombre.startsWith(`${carreraCodigo} `));
        if (!carreraSede && filaCarreras.carreras.length > 0) { rechazadas++; return; }
        if (!filaCarreras.carreras.some(item => item.nombre.startsWith(`${carreraCodigo} ·`) || item.nombre.startsWith(`${carreraCodigo} `))) filaCarreras.carreras.push({ id: Date.now() + procesadas, nombre: `${carreraCodigo} · ${carreraNombre}` });
        campus.carrerasCount = filaCarreras.carreras.length;
        procesadas++;
      });
      this.catalogoVersion.update(value => value + 1);
      this._mostrarToast(`${procesadas} carreras importadas; ${rechazadas} filas rechazadas por sede o campus.`);
    } catch { this._mostrarToast('No se pudo leer el Excel de carreras. Revisa la plantilla oficial.'); }
    input.value = '';
  }

  private leerFilasExcel(contenido: ArrayBuffer): Record<string, string>[] {
    const libro = XLSX.read(contenido, { type: 'array' });
    const hoja = libro.Sheets[libro.SheetNames[0]];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: '' }).map(fila => Object.entries(fila).reduce((resultado, [clave, valor]) => { resultado[this.normalizarCabecera(clave)] = String(valor ?? '').trim(); return resultado; }, {} as Record<string, string>));
  }

  private valorFila(fila: Record<string, string>, ...nombres: string[]): string { return nombres.map(nombre => fila[this.normalizarCabecera(nombre)] || '').find(Boolean) || ''; }
  private buscarSede(valor: string): BranchOffice | null { const clave = this.normalizarCabecera(valor); return this.sedesCatalogo.find(sede => [sede.code, sede.name, sede.branchOfficeId].some(item => this.normalizarCabecera(item) === clave)) || null; }
  private normalizarCabecera(valor: string): string { return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''); }
  private identificadorCarrera(carrera: Career): number { return [...(carrera.careerId || carrera.careerCode)].reduce((hash, caracter) => ((hash << 5) - hash + caracter.charCodeAt(0)) | 0, 0); }
  private codigoCarreraVisible(nombre: string): string { return (nombre.split(' · ')[0] || nombre.split(' ')[0] || '').trim().toUpperCase(); }
  private nombreCarreraVisible(codigo: string, nombre: string): string {
    let resultado = (nombre || '').trim();
    const prefijo = `${codigo} · `;
    while (resultado.toUpperCase().startsWith(prefijo.toUpperCase())) resultado = resultado.slice(prefijo.length).trim();
    return resultado;
  }

  public formCampusCorreos = signal<string[]>([]);
  public nuevoCorreoInput = '';

  // Acciones Campus
  public abrirModalCampus(item?: CampusItem): void {
    this.nuevoCorreoInput = '';
    if (item) {
      this.campusEditando.set(item);
      const catalogoItem = this.campusCatalogo.find(option =>
        (item.campusId && option.campus.campusId === item.campusId)
        || (item.sedeCodigo === option.sede.code && item.campusCodigo === (option.campus.code || option.campus.name))
        || (item.sede === option.sede.name && item.nombre === option.campus.name)
      );
      this.formCampusCatalogoKey = catalogoItem?.key || '';
      this.formCampusNombre = item.nombre;
      this.formCampusSede = item.sede;
      this.formCampusDireccion = item.direccion;
      this.formCampusCorreos.set([...(item.correos || [])]);
    } else {
      this.campusEditando.set(null);
      this.formCampusCatalogoKey = '';
      this.formCampusNombre = '';
      this.formCampusSede = '';
      this.formCampusDireccion = '';
      this.formCampusCorreos.set(['evaluaciones@unitepc.edu.bo']);
    }
    this.dialogCampus.set(true);
  }

  public seleccionarCampusInstitucional(): void {
    const seleccionado = this.campusCatalogo.find(item => item.key === this.formCampusCatalogoKey);
    this.formCampusNombre = seleccionado?.campus.name || '';
    this.formCampusSede = seleccionado?.sede.name || '';
  }

  public cerrarModalCampus(): void {
    this.dialogCampus.set(false);
  }

  public agregarCorreoCampusForm(): void {
    const emailLimpio = this.nuevoCorreoInput.trim().toLowerCase();
    if (!emailLimpio) return;
    if (this.formCampusCorreos().includes(emailLimpio)) {
      this._mostrarToast('El correo ya se encuentra en la lista.');
      return;
    }
    this.formCampusCorreos.update(list => [...list, emailLimpio]);
    this.nuevoCorreoInput = '';
  }

  public eliminarCorreoCampusForm(index: number): void {
    this.formCampusCorreos.update(list => list.filter((_, idx) => idx !== index));
  }

  public guardarCampusModal(): void {
    const edit = this.campusEditando();
    const correosFinales = this.formCampusCorreos().length > 0 ? this.formCampusCorreos() : ['evaluaciones@unitepc.edu.bo'];
    const catalogoItem = this.campusCatalogo.find(item => item.key === this.formCampusCatalogoKey);
    if (!catalogoItem) {
      this._mostrarToast('Selecciona un campus oficial del catálogo SEA.');
      return;
    }
    const nombre = catalogoItem.campus.name;
    const sede = catalogoItem.sede;
    const campusCodigo = catalogoItem.campus.code || catalogoItem.campus.name;
    
    if (edit) {
      const nombreAnterior = edit.nombre;
      edit.nombre = nombre;
      edit.sede = sede.name;
      edit.sedeCodigo = sede.code;
      edit.campusId = catalogoItem.campus.campusId;
      edit.campusCodigo = campusCodigo;
      edit.direccion = this.formCampusDireccion;
      edit.correos = [...correosFinales];
      const fila = this.listaCarrerasCampus.find(item => item.campus === nombreAnterior);
      if (fila) {
        fila.campus = edit.nombre;
        fila.sede = edit.sede;
        fila.sedeCodigo = edit.sedeCodigo;
      }
      this._mostrarToast(`Campus '${edit.nombre}' actualizado con éxito.`);
    } else {
      const nuevo: CampusItem = {
        id: Date.now(),
        nombre,
        sede: sede.name,
        sedeCodigo: sede.code,
        campusCodigo,
        campusId: catalogoItem.campus.campusId,
        direccion: this.formCampusDireccion,
        correos: [...correosFinales],
        carrerasCount: 0,
        activo: true
      };
      this.listaCampus.unshift(nuevo);
      this.listaCarrerasCampus.unshift({
        id: Date.now() + 1,
        campus: nuevo.nombre,
        sede: nuevo.sede,
        sedeCodigo: nuevo.sedeCodigo,
        campusCodigo: nuevo.campusCodigo,
        carreras: []
      });
      this._mostrarToast(`Campus '${nuevo.nombre}' creado con éxito.`);
    }
    this.catalogoVersion.update(value => value + 1);
    this.cerrarModalCampus();
  }

  public toggleCampus(camp: CampusItem): void {
    camp.activo = !camp.activo;
    this.catalogoVersion.update(value => value + 1);
    this._mostrarToast(`Campus '${camp.nombre}' ${camp.activo ? 'activado' : 'desactivado'}.`);
  }

  // Acciones Carreras por Campus
  public abrirModalAsignarCarrera(): void {
    if (!this.formAsignarCampus && this.listaCampus.length) this.formAsignarCampus = this.listaCampus[0].nombre;
    this.formAsignarCarreraCodigo = '';
    this.cambioCampusAsignarCarrera();
    this.dialogAsignarCarrera.set(true);
  }

  public cerrarModalAsignarCarrera(): void {
    this.dialogAsignarCarrera.set(false);
  }

  public guardarAsignacionCarreraModal(): void {
    if (this.guardandoAsignacionCarrera()) return;
    const campusSeleccionado = this.campusSeleccionadoParaCarrera();
    const campusTarget = this.listaCarrerasCampus.find(c => this.mismoCampus(c, campusSeleccionado));
    const carrerasAsignadas = this.carrerasDisponiblesParaCampus().filter(carrera => this.carrerasSeleccionadasCampus.has(carrera.id));
    const campus = campusTarget ? this.listaCampus.find(item => this.mismoCampus(campusTarget, item)) : null;
    if (!campusTarget || !campusSeleccionado || !campus) {
      this._mostrarToast('Selecciona un campus válido para guardar las asignaciones.');
      return;
    }

    const identidadCampus = {
      sedeCodigo: campus.sedeCodigo,
      campusId: campus.campusId,
      campusCodigo: campus.campusCodigo,
      campusNombre: campus.nombre
    };
    this.guardandoAsignacionCarrera.set(true);
    this._campusCarreras.guardarRemoto(identidadCampus, carrerasAsignadas).subscribe({
      next: carreras => {
        campusTarget.carreras = carreras.map((carrera, indice) => ({
          id: indice + 1,
          nombre: `${carrera.codigo} · ${this.nombreCarreraVisible(carrera.codigo, carrera.nombre)}`
        }));
        campus.carrerasCount = carreras.length;
        this.catalogoVersion.update(value => value + 1);
        this.guardandoAsignacionCarrera.set(false);
        this.cerrarModalAsignarCarrera();
        this._mostrarToast(`${carreras.length} carrera(s) guardada(s) en el servidor para '${campusTarget.campus}'.`);
      },
      error: error => {
        this.guardandoAsignacionCarrera.set(false);
        const mensaje = error?.status === 403
          ? 'No tienes permisos para guardar asignaciones de campus.'
          : 'No se pudo guardar la asignación en el servidor. Verifica la conexión e inténtalo nuevamente.';
        this._mostrarToast(mensaje);
      }
    });
  }

  public editarCarreraCampus(row: CarreraCampusItem, carr: { id: number; nombre: string }): void {
    this._mostrarToast(`Editando carrera '${carr.nombre}' en '${row.campus}'.`);
  }

  public quitarCarreraCampus(row: CarreraCampusItem, carr: { id: number; nombre: string }): void {
    row.carreras = row.carreras.filter(c => c.id !== carr.id);
    this._mostrarToast(`Carrera '${carr.nombre}' removida de '${row.campus}'.`);
  }

  // Acciones Usuarios Evaluadores
  public abrirModalUsuario(item?: UsuarioEvaluadorItem): void {
    if (item) {
      this.usuarioEditando.set(item);
      this.formUsuarioNombre = item.nombre;
      this.formUsuarioEmail = item.email;
      this.formUsuarioCampus = item.campus[0] || 'COLONIAL';
    } else {
      this.usuarioEditando.set(null);
      this.formUsuarioNombre = '';
      this.formUsuarioEmail = '';
      this.formUsuarioCampus = 'COLONIAL';
    }
    this.dialogUsuario.set(true);
  }

  public cerrarModalUsuario(): void {
    this.dialogUsuario.set(false);
  }

  public guardarUsuarioModal(): void {
    const edit = this.usuarioEditando();
    if (edit) {
      edit.nombre = this.formUsuarioNombre;
      edit.email = this.formUsuarioEmail;
      edit.campus = [this.formUsuarioCampus];
      this._mostrarToast(`Evaluador '${edit.nombre}' actualizado con éxito.`);
    } else {
      const nuevo: UsuarioEvaluadorItem = {
        id: Date.now(),
        nombre: this.formUsuarioNombre || 'NUEVO EVALUADOR',
        email: this.formUsuarioEmail || 'evaluador@unitepc.edu.bo',
        campus: [this.formUsuarioCampus],
        carreras: ['LICENCIATURA EN INGENIERÍA DE SISTEMAS'],
        activo: true
      };
      this.listaUsuariosEvaluadores.unshift(nuevo);
      this._mostrarToast(`Evaluador '${nuevo.nombre}' agregado con éxito.`);
    }
    this.cerrarModalUsuario();
  }

  public toggleAccesoUsuario(usr: UsuarioEvaluadorItem): void {
    usr.activo = !usr.activo;
    this._mostrarToast(`Acceso al sistema para '${usr.nombre}' ${usr.activo ? 'activado' : 'desactivado'}.`);
  }

  public quitarRolUsuario(usr: UsuarioEvaluadorItem): void {
    this.listaUsuariosEvaluadores = this.listaUsuariosEvaluadores.filter(u => u.id !== usr.id);
    this._mostrarToast(`Rol de evaluador removido para '${usr.nombre}'.`);
  }

  // Acciones Configuración
  public guardarConfiguracion(): void {
    this.normalizarRatioConfiguracion();
    this.examenEnCurso = this.examenesEnCursoSeleccionados().join(',');
    this.guardandoConfiguracion.set(true);
    this._configuracionService.guardar({
      ratioEstudiantesPorVariante: this.ratioEstudiantesPorVariante,
      examenEnCurso: this.examenEnCurso,
      validarCuotasGrupos: this.validarCuotasGrupos,
      validarHabilitacionAlumnos: this.validarHabilitacionAlumnos,
      permitirDirectorEdicionRoles: this.permitirDirectorEdicionRoles,
      permitirDirectorSegundaInstancia: this.permitirDirectorSegundaInstancia,
      duracionExamenVirtualMinutos: this.normalizarDuracionVirtual(),
      cuentaRegresivaInicioVirtualSegundos: this.normalizarCuentaRegresivaVirtual(),
      formatoHoja: this.typstFormatoHoja,
      tipoLetra: this.typstFuente,
      tamanoLetraPt: this.typstTamanoFuente,
      espaciadoLeading: this.typstLeading,
      estructuraPreguntas: this.estructuraParaGuardar(),
      minutosAntesEntrega: this.tiempoMinutosAntesEntrega,
      horasAntesGeneracion: this.tiempoHorasAntesGeneracion,
      horasPostPatron: this.tiempoHorasPostPatron,
      horasAntesLista: this.tiempoHorasAntesLista,
      horasCandado72: this.tiempoHorasCandado72,
      minutosMinimosDevolucion: this.tiempoMinutosMinimosDevolucion
    }).subscribe({
      next: configuracion => {
        this.aplicarConfiguracion(configuracion);
        this.guardandoConfiguracion.set(false);
        this._mostrarToast(`Configuración guardada: ${configuracion.formatoHoja}, ${configuracion.tipoLetra} ${configuracion.tamanoLetraPt} pt.`);
      },
      error: () => {
        this.guardandoConfiguracion.set(false);
        this._mostrarToast('No se pudo guardar la configuración en el servidor.');
      }
    });
  }

  public normalizarRatioConfiguracion(): void {
    const ratio = Number(this.ratioEstudiantesPorVariante);
    this.ratioEstudiantesPorVariante = Number.isFinite(ratio)
      ? Math.min(30, Math.max(1, Math.trunc(ratio)))
      : 5;
  }

  public guardarTiempos(): void {
    this.duracionExamenVirtualMinutos = this.normalizarDuracionVirtual();
    this.cuentaRegresivaInicioVirtualSegundos = this.normalizarCuentaRegresivaVirtual();
    this.examenEnCurso = this.examenesEnCursoSeleccionados().join(',');
    this._configuracionService.guardar({
      ratioEstudiantesPorVariante: this.ratioEstudiantesPorVariante,
      examenEnCurso: this.examenEnCurso,
      validarCuotasGrupos: this.validarCuotasGrupos,
      validarHabilitacionAlumnos: this.validarHabilitacionAlumnos,
      permitirDirectorEdicionRoles: this.permitirDirectorEdicionRoles,
      permitirDirectorSegundaInstancia: this.permitirDirectorSegundaInstancia,
      duracionExamenVirtualMinutos: this.duracionExamenVirtualMinutos,
      cuentaRegresivaInicioVirtualSegundos: this.cuentaRegresivaInicioVirtualSegundos,
      formatoHoja: this.typstFormatoHoja,
      tipoLetra: this.typstFuente,
      tamanoLetraPt: this.typstTamanoFuente,
      espaciadoLeading: this.typstLeading,
      estructuraPreguntas: this.estructuraParaGuardar(),
      minutosAntesEntrega: this.tiempoMinutosAntesEntrega,
      horasAntesGeneracion: this.tiempoHorasAntesGeneracion,
      horasPostPatron: this.tiempoHorasPostPatron,
      horasAntesLista: this.tiempoHorasAntesLista,
      horasCandado72: this.tiempoHorasCandado72,
      minutosMinimosDevolucion: this.tiempoMinutosMinimosDevolucion
    }).subscribe({
      next: configuracion => {
        this.aplicarConfiguracion(configuracion);
        this._mostrarToast(`Configuración de tiempos guardada exitosamente para la gestión ${this.gestionTiempos}.`);
      },
      error: () => this._mostrarToast('No se pudo guardar la configuración de tiempos en el servidor.')
    });
  }

  private normalizarDuracionVirtual(): number {
    const duracion = Number(this.duracionExamenVirtualMinutos);
    return Number.isFinite(duracion) ? Math.min(480, Math.max(1, Math.trunc(duracion))) : 45;
  }

  private normalizarCuentaRegresivaVirtual(): number {
    const segundos = Number(this.cuentaRegresivaInicioVirtualSegundos);
    return Number.isFinite(segundos) ? Math.min(120, Math.max(0, Math.trunc(segundos))) : 15;
  }

  private _mostrarToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 3500);
  }
}
