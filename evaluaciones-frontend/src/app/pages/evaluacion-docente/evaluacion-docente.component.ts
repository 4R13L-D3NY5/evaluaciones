import { UNITEPC_LOGO_PNG } from '../../core/constants/unitepc-assets';
import { jsPDF } from 'jspdf';
import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EvaluacionesStorageService } from '../../core/services/evaluaciones-storage.service';
import { UnitepcGatewayService } from '../../core/services/unitepc-gateway.service';
import { AuthService } from '../../core/services/auth.service';
import { EvaluacionDocenteService } from '../../core/services/evaluacion-docente.service';
import { BranchOffice, Career, Course, GroupItem } from '../../core/models/unitepc-gateway.models';
import {
  EvaluacionInstrumento,
  EvaluacionSeccion,
  EvaluacionCriterio,
  EvaluacionDocenteRegistro,
  EvaluacionDocenteAplicarRequest,
  EvaluacionDocenteRespuesta,
  EstudianteAvanceEvaluacion,
  EvaluacionConsolidadaDocenteMateria,
  SemestreHabilitacionEstado,
  HabilitarSemestresRequest,
  DocenteRatificacionMateria,
  ModificarRatificacionRequest,
  CumplimientoEvaluacion,
  PeriodoEvaluacionDocenteEstado,
  FichaOficialMateriaDocente,
  AreaPuntajeEstudiante,
  ObservacionTercero,
  FirmanteOficial,
  FirmanteConfiguracion,
  GuardarObservacionesDirectorRequest,
  GuardarObservacionTerceroRequest,
  ValidacionRol,
  ConfiguracionVentanasValidacion,
  GuardarValidacionRolRequest,
  AsignarDocenteAcefaliaRequest,
  DocenteBusqueda,
  CorteVersionResumen,
  CorteVersionItem,
  CorteVersionDetalle,
  CerrarPeriodoResponse
} from '../../core/models/evaluacion-docente.models';

export interface FormCriterioItem {
  id?: string;
  numero: string;
  enunciado: string;
}

export interface FormSeccionItem {
  id?: string;
  codigo: string;
  nombre: string;
  descripcion?: string;
  criterios: FormCriterioItem[];
}
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

export interface MateriaDocenteItem {
  cursoId: string;
  materiaCodigo: string;
  materiaNombre: string;
  semestre: number;
  horas: number;
  grupoCodigo: string;
  tipoClase: string;
  registroEvaluacion?: EvaluacionDocenteRegistro;
  consolidado?: EvaluacionConsolidadaDocenteMateria;
  ratificacion?: DocenteRatificacionMateria;
}

export interface DocenteEvaluacionRow {
  docenteNombre: string;
  docenteCi?: string;
  materias: MateriaDocenteItem[];
  totalMaterias: number;
  evaluadasCount: number;
  porcentajeEvaluacion: number;
  promedioPuntaje: number | null;
  // Métricas Consolidadas (50% Director + 50% Estudiantes)
  promedioConsolidado: number | null;
  promedioDirector50: number | null;
  promedioEstudiantes50: number | null;
  totalMatriculadosCarrera: number;
  totalEvaluaronCarrera: number;
  porcentajeParticipacionEstudiantes: number;
}

@Component({
  selector: 'sea-evaluacion-docente',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6">
      
      <!-- Page Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <div class="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <i class="pi pi-user-edit text-base"></i>
            </div>
            <h2 class="text-2xl font-black tracking-tight text-foreground">Evaluación Docente</h2>
            @if (esVicerrector()) {
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-800">
                <i class="pi pi-eye text-xs"></i>
                Modo Supervisión · Vicerrectorado
              </span>
            }
          </div>
          <p class="text-xs text-muted-foreground mt-1">
            @if (esVicerrector()) {
              Supervisión de resultados consolidados, avance estudiantil y reportes oficiales para Vicerrectorado.
            } @else {
              Evaluación de la competencia y desempeño docente por Director de Carrera y Administrador.
            }
          </p>
        </div>

        <!-- Selector de Pestañas y Reporte -->
        <div class="flex items-center gap-2">
          @if (!esTalentoHumano() && vistaActiva() === 'evaluaciones') {
            <button 
              type="button" 
              (click)="descargarReporteCarreraPdf()"
              [disabled]="docentesTotales().length === 0"
              title="Descargar reporte oficial consolidado de evaluación docente en formato PDF con firma del Director de Carrera"
              class="bg-card hover:bg-muted text-foreground border border-red-200 hover:border-red-300 font-bold text-xs py-2 px-3.5 rounded-xl flex items-center gap-2 shadow-2xs transition-colors cursor-pointer disabled:opacity-50">
              <i class="pi pi-file-pdf text-red-600 text-sm"></i>
              <span>Descargar Reporte PDF</span>
            </button>
          }
          <div class="bg-muted p-1 rounded-xl flex items-center gap-1 border border-border">
            @if (!esTalentoHumano()) {
              <button 
                type="button"
                (click)="vistaActiva.set('evaluaciones')"
                [class]="vistaActiva() === 'evaluaciones' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
                class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-users text-xs"></i>
                <span>Evaluación por Docentes</span>
              </button>
              <button 
                type="button"
                (click)="cambiarASemestres()"
                [class]="vistaActiva() === 'semestres' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
                class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-clock text-xs"></i>
                <span>Habilitación por Semestre</span>
              </button>
              <button 
                type="button"
                (click)="cambiarAEstudiantes()"
                [class]="vistaActiva() === 'estudiantes' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
                class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-id-card text-xs"></i>
                <span>Seguimiento Estudiantil</span>
              </button>
            }

            <!-- Pestaña Ratificación por Materia -->
            <button 
              type="button"
              (click)="cambiarARatificaciones()"
              [class]="vistaActiva() === 'ratificaciones' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
              class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
              <i class="pi pi-check-circle text-xs"></i>
              <span>Ratificación por Materia</span>
            </button>

            <!-- Pestaña Cumplimiento Institucional -->
            <button 
              type="button"
              (click)="cambiarACumplimiento()"
              [class]="vistaActiva() === 'cumplimiento' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
              class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
              <i class="pi pi-chart-bar text-xs"></i>
              <span>Cumplimiento</span>
            </button>

            @if (esAdminOResponsable() && !esTalentoHumano()) {
              <button 
                type="button"
                (click)="vistaActiva.set('instrumentos')"
                [class]="vistaActiva() === 'instrumentos' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
                class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-sliders-h text-xs"></i>
                <span>Gestor de Tests</span>
              </button>

              <button 
                type="button"
                (click)="cambiarAFirmantes()"
                [class]="vistaActiva() === 'firmantes' ? 'bg-card text-primary font-black shadow-2xs' : 'text-muted-foreground hover:text-foreground'"
                class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-id-card text-xs"></i>
                <span>Firmantes Oficiales</span>
              </button>
            }
          </div>
        </div>
      </div>

      <!-- Banner de Estado de Período de Evaluación Docente y Cierre Centralizado -->
      <div class="rounded-xl border p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs"
           [class]="periodoEvaluacionAbierto() ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-rose-500/10 border-rose-500/30'">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-lg flex items-center justify-center font-bold shrink-0"
               [class]="periodoEvaluacionAbierto() ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'">
            <i [class]="periodoEvaluacionAbierto() ? 'pi pi-lock-open text-base' : 'pi pi-lock text-base'"></i>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-black uppercase tracking-wider"
                    [class]="periodoEvaluacionAbierto() ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'">
                {{ periodoEvaluacionAbierto() ? 'Período de Evaluación Docente: ABIERTO' : 'Período de Evaluación Docente: CERRADO' }}
              </span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    [class]="periodoEvaluacionAbierto() ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'">
                {{ periodoEvaluacionAbierto() ? 'Evaluaciones en curso' : 'Evaluaciones bloqueadas' }}
              </span>
            </div>
            <p class="text-[11px] text-muted-foreground mt-0.5 m-0">
              @if (periodoEvaluacionAbierto()) {
                Directores de carrera y estudiantes pueden registrar evaluaciones normalmente en las asignaturas vigentes.
              } @else {
                El período se encuentra oficialmente cerrado por la Administración Central. No se admiten nuevas evaluaciones ni modificaciones operativas.
              }
            </p>
          </div>
        </div>

        @if (auth.tieneRol(['ADMINISTRADOR_SISTEMA'])) {
          <div class="shrink-0 flex items-center gap-2">
            <button 
              type="button" 
              (click)="modalCierrePeriodo.set(true)"
              [disabled]="conmutandoPeriodo()"
              [class]="periodoEvaluacionAbierto() ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700' : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'"
              class="font-black text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50">
              <i [class]="periodoEvaluacionAbierto() ? 'pi pi-lock' : 'pi pi-lock-open'" class="text-xs"></i>
              <span>{{ periodoEvaluacionAbierto() ? 'Cerrar Período de Evaluación' : 'Reabrir Período de Evaluación' }}</span>
            </button>
          </div>
        }
      </div>

      <!-- =================================================================== -->
      <!-- VISTA 1: EVALUACIÓN POR DOCENTES (Director / Admin)                 -->
      <!-- =================================================================== -->
      @if (vistaActiva() === 'evaluaciones') {

        <!-- Filtros Superiores -->
        <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            
            <!-- Selector de Gestión -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-calendar text-primary text-[10px]"></i> Gestión Académica
              </label>
              <select 
                [ngModel]="storage.gestionActiva()" 
                (ngModelChange)="onGestionChange($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none cursor-pointer focus:border-primary">
                <option value="II-2026">II-2026 (Gestión Activa)</option>
                <option value="I-2026">I-2026 (Anterior)</option>
                <option value="II-2025">II-2025 (Histórico)</option>
              </select>
            </div>

            <!-- Selector de Sede -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-building text-primary text-[10px]"></i> Sede Académica
              </label>
              <select 
                [ngModel]="filtroSedeCodigo" 
                (ngModelChange)="onSedeChange($event)"
                [disabled]="cargandoSedes()"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
                @if (cargandoSedes()) {
                  <option value="">Cargando sedes...</option>
                } @else {
                  @for (sede of sedes(); track sede.branchOfficeId) {
                    <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
                  }
                }
              </select>
            </div>

            <!-- Selector de Carrera -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-graduation-cap text-primary text-[10px]"></i> Carrera
              </label>
              <select 
                [ngModel]="filtroCarreraCodigo" 
                (ngModelChange)="onCarreraChange($event)"
                [disabled]="cargandoCarreras() || !filtroSedeCodigo"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
                @if (cargandoCarreras()) {
                  <option value="">Cargando carreras...</option>
                } @else {
                  @for (carrera of carreras(); track carrera.careerId) {
                    <option [value]="carrera.careerCode">{{ carrera.careerName }} ({{ carrera.careerCode }})</option>
                  }
                }
              </select>
            </div>

            <!-- Buscador -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-search text-primary text-[10px]"></i> Buscar Docente o Materia
              </label>
              <div class="relative">
                <input 
                  type="text" 
                  [ngModel]="busquedaTexto()" 
                  (ngModelChange)="busquedaTexto.set($event)"
                  placeholder="Ej: Jaime Santiváñez, Contabilidad..."
                  class="w-full bg-muted/70 border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-medium text-foreground outline-none focus:border-primary placeholder:text-muted-foreground" />
                <i class="pi pi-search absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs"></i>
              </div>
            </div>

          </div>

          <!-- Filtro de Estado Docente -->
          <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/60">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Estado Evaluación:</span>
              <button 
                type="button" 
                (click)="filtroEstado.set('todos')" 
                [class]="filtroEstado() === 'todos' ? 'bg-primary text-primary-foreground font-black' : 'bg-muted text-muted-foreground hover:text-foreground font-bold'" 
                class="px-2.5 py-1 rounded-lg text-xs transition-colors">
                Todos ({{ docentesTotales().length }})
              </button>
              <button 
                type="button" 
                (click)="filtroEstado.set('completados')" 
                [class]="filtroEstado() === 'completados' ? 'bg-emerald-600 text-white font-black' : 'bg-muted text-muted-foreground hover:text-foreground font-bold'" 
                class="px-2.5 py-1 rounded-lg text-xs transition-colors">
                Completados 100% ({{ totalCompletados() }})
              </button>
              <button 
                type="button" 
                (click)="filtroEstado.set('en_progreso')" 
                [class]="filtroEstado() === 'en_progreso' ? 'bg-blue-600 text-white font-black' : 'bg-muted text-muted-foreground hover:text-foreground font-bold'" 
                class="px-2.5 py-1 rounded-lg text-xs transition-colors">
                En Progreso ({{ totalEnProgreso() }})
              </button>
              <button 
                type="button" 
                (click)="filtroEstado.set('pendientes')" 
                [class]="filtroEstado() === 'pendientes' ? 'bg-amber-600 text-white font-black' : 'bg-muted text-muted-foreground hover:text-foreground font-bold'" 
                class="px-2.5 py-1 rounded-lg text-xs transition-colors">
                Sin Evaluar ({{ totalSinEvaluar() }})
              </button>
            </div>

            <!-- Info Instrumento Vigente -->
            @if (instrumentoVigente(); as inst) {
              <div class="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground bg-muted/50 px-3 py-1 rounded-lg border border-border">
                <i class="pi pi-check-circle text-emerald-600 text-xs"></i>
                <span>Test en Vigencia: <strong>{{ inst.titulo }}</strong> ({{ inst.totalCriterios }} ítems)</span>
              </div>
            }
          </div>
        </div>

        <!-- KPIs Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-card border border-border rounded-xl p-5 shadow-xs flex items-center justify-between">
            <div class="space-y-0.5">
              <span class="text-3xl font-black text-foreground font-mono">{{ docentesTotales().length }}</span>
              <p class="text-xs font-bold text-muted-foreground">Total Docentes en Carrera</p>
            </div>
            <div class="h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <i class="pi pi-users text-xl"></i>
            </div>
          </div>

          <div class="bg-card border border-border rounded-xl p-5 shadow-xs flex items-center justify-between">
            <div class="space-y-0.5">
              <span class="text-3xl font-black text-emerald-600 font-mono">{{ totalCompletados() }}</span>
              <p class="text-xs font-bold text-muted-foreground">Evaluación Completa (100%)</p>
            </div>
            <div class="h-12 w-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <i class="pi pi-check-circle text-xl"></i>
            </div>
          </div>

          <div class="bg-card border border-border rounded-xl p-5 shadow-xs flex items-center justify-between">
            <div class="space-y-0.5">
              <span class="text-3xl font-black text-blue-600 font-mono">{{ totalEnProgreso() }}</span>
              <p class="text-xs font-bold text-muted-foreground">En Progreso de Evaluación</p>
            </div>
            <div class="h-12 w-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <i class="pi pi-spinner text-xl"></i>
            </div>
          </div>

          <div class="bg-card border border-border rounded-xl p-5 shadow-xs flex items-center justify-between">
            <div class="space-y-0.5">
              <span class="text-3xl font-black text-amber-600 font-mono">{{ totalSinEvaluar() }}</span>
              <p class="text-xs font-bold text-muted-foreground">Sin Evaluar (0%)</p>
            </div>
            <div class="h-12 w-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <i class="pi pi-clock text-xl"></i>
            </div>
          </div>
        </div>

        <!-- Tabla de Docentes y Porcentaje de Evaluación -->
        <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          @if (cargandoDocentes()) {
            <div class="p-12 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
              <i class="pi pi-spin pi-spinner text-2xl text-primary"></i>
              <span>Cargando lista oficial de docentes y asignaturas...</span>
            </div>
          } @else if (docentesFiltrados().length === 0) {
            <div class="p-12 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
              <i class="pi pi-info-circle text-2xl"></i>
              <span>No se encontraron docentes con los filtros aplicados en esta carrera.</span>
            </div>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-border bg-muted/40 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    <th class="p-3.5">Docente</th>
                    <th class="p-3.5">Materias que Dicta</th>
                    <th class="p-3.5 text-center">Avance de Evaluación</th>
                    <th class="p-3.5 text-center">Calificación Consolidada (100 Pts)</th>
                    <th class="p-3.5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border text-xs">
                  @for (doc of docentesFiltrados(); track doc.docenteNombre) {
                    <tr class="hover:bg-muted/15 transition-colors">
                      
                      <!-- Docente -->
                      <td class="p-3.5 align-top">
                        <div class="flex items-center gap-2.5">
                          <div class="h-8 w-8 rounded-full bg-indigo-100 text-primary flex items-center justify-center text-xs font-black shrink-0 border border-indigo-200">
                            {{ obtenerIniciales(doc.docenteNombre) }}
                          </div>
                          <div class="min-w-0">
                            <div class="font-black text-foreground text-xs truncate">{{ doc.docenteNombre }}</div>
                            <div class="text-[10px] text-muted-foreground">
                              {{ doc.totalMaterias }} {{ doc.totalMaterias === 1 ? 'materia asignada' : 'materias asignadas' }}
                              @if (doc.docenteCi) {
                                · CI: {{ doc.docenteCi }}
                              }
                            </div>
                          </div>
                        </div>
                      </td>

                      <!-- Materias que dicta (chips agrupados por asignatura) -->
                      <td class="p-3.5 align-top">
                        <div class="flex flex-wrap gap-1.5 max-w-md">
                          @for (grupoMat of agruparMateriasChip(doc.materias); track grupoMat.rep.materiaCodigo) {
                            <div 
                              [class]="grupoMat.rep.registroEvaluacion 
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                                : (grupoMat.rep.consolidado && (grupoMat.rep.consolidado.totalEstudiantesEvaluaron || 0) > 0 ? 'bg-purple-50 border-purple-200 text-purple-900' : 'bg-muted/80 border-border text-muted-foreground')"
                              class="border rounded-lg px-2.5 py-1 text-[11px] font-medium flex flex-col gap-0.5 shadow-2xs">
                              <div class="flex items-center gap-1.5 flex-wrap">
                                @if (grupoMat.rep.registroEvaluacion) {
                                  <i class="pi pi-check-circle text-emerald-600 text-[10px]"></i>
                                } @else {
                                  <i class="pi pi-clock text-amber-500 text-[10px]"></i>
                                }
                                <span class="font-bold text-foreground">{{ grupoMat.rep.materiaNombre }}</span>
                                @if (grupoMat.grupos.length > 1) {
                                  <span class="px-1.5 py-0.2 rounded bg-background/80 border border-border text-[9px] font-bold text-muted-foreground"
                                        [title]="'Grupos: ' + grupoMat.grupos.join(', ') + (grupoMat.gruposEvaluados.length > 0 ? ' | Evaluado en: ' + grupoMat.gruposEvaluados.join(', ') : '')">
                                    {{ grupoMat.grupos.length }} grupos ({{ grupoMat.grupos.slice(0, 3).join(', ') }}{{ grupoMat.grupos.length > 3 ? '...' : '' }})
                                  </span>
                                } @else if (grupoMat.grupos.length === 1) {
                                  <span class="text-[9px] font-mono text-muted-foreground">({{ grupoMat.grupos[0] }})</span>
                                }
                              </div>
                              @if (grupoMat.gruposEvaluados.length > 0 && grupoMat.grupos.length > 1) {
                                <div class="text-[9px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                  Evaluado en: {{ grupoMat.gruposEvaluados.join(', ') }}
                                </div>
                              }
                              @if (grupoMat.rep.consolidado; as cons) {
                                <div class="flex items-center gap-1.5 text-[10px] mt-0.5">
                                  <span class="bg-primary/10 text-primary font-mono font-black px-1.5 py-0.2 rounded text-[9px]">
                                    {{ cons.puntajeFinal100 }} pts
                                  </span>
                                  <span class="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-black text-[9px] uppercase tracking-wide border"
                                        [class]="obtenerEstadoRatificacion(doc, grupoMat.rep).estado === 'RATIFICADO' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-rose-100 text-rose-800 border-rose-300'">
                                    <i [class]="obtenerEstadoRatificacion(doc, grupoMat.rep).estado === 'RATIFICADO' ? 'pi pi-check' : 'pi pi-times'" class="text-[8px]"></i>
                                    <span>{{ obtenerEstadoRatificacion(doc, grupoMat.rep).estado === 'RATIFICADO' ? 'Ratificado' : 'No Ratificado' }}</span>
                                  </span>
                                  <span class="text-muted-foreground font-mono text-[9px]">
                                    Est: {{ cons.totalEstudiantesEvaluaron }}/{{ cons.totalEstudiantesMatriculados }} ({{ cons.estudiantesPuntos50 }} pts)
                                  </span>
                                </div>
                              }
                            </div>
                          }
                        </div>
                      </td>

                      <!-- Avance de Evaluación (Director y Estudiantes) -->
                      <td class="p-3.5 text-center align-top">
                        <div class="flex flex-col items-center gap-2">
                          
                          <!-- Avance Director -->
                          <div class="w-full max-w-[190px] bg-muted/40 p-2 rounded-lg border border-border/50 text-left">
                            <div class="flex items-center justify-between text-[10px] font-bold">
                              <span class="text-muted-foreground flex items-center gap-1">
                                <i class="pi pi-user text-primary text-[10px]"></i> Director (50%)
                              </span>
                              <span [class]="doc.porcentajeEvaluacion === 100 ? 'text-emerald-600' : (doc.porcentajeEvaluacion > 0 ? 'text-blue-600' : 'text-amber-600')" class="font-mono font-black">
                                {{ doc.porcentajeEvaluacion }}% ({{ doc.evaluadasCount }}/{{ doc.totalMaterias }})
                              </span>
                            </div>
                            <div class="h-1.5 w-full bg-muted rounded-full overflow-hidden mt-1 border border-border/40">
                              <div [class]="doc.porcentajeEvaluacion === 100 ? 'bg-emerald-500' : (doc.porcentajeEvaluacion > 0 ? 'bg-blue-600' : 'bg-amber-400')"
                                   class="h-full transition-all duration-300"
                                   [style.width.%]="doc.porcentajeEvaluacion"></div>
                            </div>
                          </div>

                          <!-- Avance Estudiantes -->
                          <div class="w-full max-w-[190px] bg-muted/40 p-2 rounded-lg border border-border/50 text-left">
                            <div class="flex items-center justify-between text-[10px] font-bold">
                              <span class="text-muted-foreground flex items-center gap-1">
                                <i class="pi pi-users text-purple-600 text-[10px]"></i> Estudiantes (50%)
                              </span>
                              <span [class]="doc.totalEvaluaronCarrera > 0 ? 'text-purple-600' : 'text-muted-foreground'" class="font-mono font-black">
                                {{ doc.totalEvaluaronCarrera }}/{{ doc.totalMatriculadosCarrera }} ({{ doc.porcentajeParticipacionEstudiantes }}%)
                              </span>
                            </div>
                            <div class="h-1.5 w-full bg-muted rounded-full overflow-hidden mt-1 border border-border/40">
                              <div class="h-full bg-purple-500 transition-all duration-300"
                                   [style.width.%]="doc.porcentajeParticipacionEstudiantes"></div>
                            </div>
                          </div>

                        </div>
                      </td>

                      <!-- Calificación Consolidada (50 Director + 50 Estudiantes) -->
                      <td class="p-3.5 text-center align-top">
                        @if (doc.promedioConsolidado !== null) {
                          <div class="font-black font-mono text-sm text-foreground">
                            {{ doc.promedioConsolidado }} / 100 Pts
                          </div>
                          <span 
                            [class]="doc.promedioConsolidado >= 80 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : (doc.promedioConsolidado >= 51 ? 'text-blue-700 bg-blue-50 border-blue-200' : 'text-amber-700 bg-amber-50 border-amber-200')"
                            class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold border mt-0.5">
                            {{ doc.promedioConsolidado >= 80 ? 'Sobresaliente' : (doc.promedioConsolidado >= 51 ? 'Aprobado' : 'Reprobado') }}
                          </span>
                          <div class="text-[9px] text-muted-foreground mt-1 font-mono">
                            Dir: {{ doc.promedioDirector50 }}/50 · Est: {{ doc.promedioEstudiantes50 }}/50
                          </div>
                        } @else {
                          <span class="text-muted-foreground text-xs italic">Sin evaluaciones</span>
                        }
                      </td>

                      <!-- Acciones -->
                      <td class="p-3.5 text-right align-top">
                        <div class="flex items-center justify-end gap-1.5">
                          <button 
                            type="button" 
                            (click)="descargarReporteDocentePdf(doc)"
                            [disabled]="doc.evaluadasCount === 0"
                            title="Descargar reporte oficial consolidado de este docente en formato PDF con firma y desglose"
                            class="px-2.5 py-1.5 rounded-xl border border-red-200/80 hover:border-red-300 bg-card hover:bg-red-50/50 text-red-700 text-xs font-bold transition-all inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                            <i class="pi pi-file-pdf text-red-600 text-xs"></i>
                            <span>Reporte PDF</span>
                          </button>
                          <button 
                            type="button" 
                            (click)="alternarExpansionDocente(doc.docenteNombre)"
                            class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold transition-all inline-flex items-center gap-1.5 shadow-2xs cursor-pointer">
                            <span>{{ docenteExpandido(doc.docenteNombre) ? 'Ocultar Materias' : (puedeOperar() ? 'Gestionar / Evaluar' : 'Ver Materias / Detalle') }}</span>
                            <i [class]="docenteExpandido(doc.docenteNombre) ? 'pi pi-chevron-up text-[10px]' : 'pi pi-chevron-down text-[10px]'"></i>
                          </button>
                        </div>
                      </td>

                    </tr>

                    <!-- Panel Expandido de Materias del Docente -->
                    @if (docenteExpandido(doc.docenteNombre)) {
                      <tr class="bg-muted/30">
                        <td colspan="5" class="p-4 pl-12 border-b border-border">
                          <div class="bg-card border border-border rounded-xl p-4 space-y-3 shadow-2xs">
                            <div class="flex items-center justify-between border-b border-border pb-2">
                              <span class="text-xs font-black text-foreground uppercase tracking-wider">
                                Materias asignadas a {{ doc.docenteNombre }}
                              </span>
                              <span class="text-[11px] text-muted-foreground font-bold">
                                Desglose de Evaluación Oficial (50 Pts Director + 50 Pts Estudiantes)
                              </span>
                            </div>

                            <div class="divide-y divide-border/60">
                              @for (mat of doc.materias; track mat.materiaCodigo) {
                                <div class="py-3 flex flex-col gap-2">
                                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                      <div class="flex items-center gap-2">
                                        <span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono font-black text-[10px]">
                                          {{ mat.materiaCodigo }}
                                        </span>
                                        <strong class="text-xs text-foreground">{{ mat.materiaNombre }}</strong>
                                      </div>
                                      <div class="text-[10px] text-muted-foreground mt-0.5">
                                        Semestre {{ mat.semestre }} · {{ mat.horas }} Horas · Grupos: {{ mat.consolidado?.grupoCodigo || mat.grupoCodigo }}
                                      </div>
                                    </div>

                                    <div class="flex items-center gap-2 self-end sm:self-center">
                                      @if (obtenerEstadoRatificacion(doc, mat); as estadoRatif) {
                                        <span class="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border shadow-2xs inline-flex items-center gap-1"
                                              [class]="estadoRatif.estado === 'RATIFICADO' ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'">
                                          <i [class]="estadoRatif.estado === 'RATIFICADO' ? 'pi pi-check' : 'pi pi-times'" class="text-[9px]"></i>
                                          <span>{{ estadoRatif.estado === 'RATIFICADO' ? 'RATIFICADO' : 'NO RATIFICADO' }}</span>
                                        </span>

                                        @if (estadoRatif.modificadoManualmente) {
                                          <span class="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 text-[9px] font-bold border border-purple-200 inline-flex items-center gap-1"
                                                [title]="'Modificado por: ' + (estadoRatif.modificadoPor || 'Administración') + '\nMotivo: ' + (estadoRatif.motivo || 'Sin detalle')">
                                            <i class="pi pi-pencil text-[8px]"></i> Manual
                                          </span>
                                        }
                                      }

                                      @if (puedeModificarRatificacion()) {
                                        <button 
                                          type="button" 
                                          (click)="abrirModalRatificarDesdeDocente(doc, mat)"
                                          title="Modificar estado de ratificación de esta materia"
                                          class="px-2.5 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer">
                                          <i class="pi pi-sync text-[10px]"></i>
                                          <span>Cambiar Ratificación</span>
                                        </button>
                                      }

                                      @if (mat.registroEvaluacion; as reg) {
                                        <button 
                                          type="button" 
                                          (click)="abrirFichaOficial(doc, mat)"
                                          class="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                                          title="Ver Ficha Oficial de Evaluación Docente por Asignatura">
                                          <i class="pi pi-file text-primary"></i>
                                          <span>Ficha Oficial</span>
                                        </button>
                                        @if (esAdminOResponsable()) {
                                          <button 
                                            type="button" 
                                            (click)="confirmarRestablecer(doc, mat)"
                                            title="Restablecer evaluación (Exclusivo Administrador)"
                                            class="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer">
                                            <i class="pi pi-undo text-[10px]"></i>
                                            <span>Restablecer</span>
                                          </button>
                                        }
                                      } @else {
                                        @if (puedeOperar()) {
                                          <button 
                                            type="button" 
                                            (click)="iniciarEvaluacionMateria(doc, mat)"
                                            class="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer">
                                            <i class="pi pi-pencil text-xs"></i>
                                            <span>Evaluar Docente en esta Materia</span>
                                          </button>
                                        } @else {
                                          <span class="px-2.5 py-1.5 rounded-xl bg-muted text-muted-foreground border border-border text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs">
                                            <i class="pi pi-clock text-[11px] text-amber-500"></i>
                                            <span>Sin evaluación del Director</span>
                                          </span>
                                        }
                                      }
                                    </div>
                                  </div>

                                  <!-- Dashboard Consolidado 50/50 de la Asignatura -->
                                  <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5 my-1 p-2.5 bg-muted/40 rounded-xl border border-border">
                                    
                                    <!-- Aporte Director (50 Pts) -->
                                    <div class="space-y-1">
                                      <div class="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                        <i class="pi pi-user text-primary text-[10px]"></i>
                                        <span>1. Director (Máx 50 Pts)</span>
                                      </div>
                                      @if (mat.consolidado?.directorEvaluado) {
                                        <div class="flex items-baseline gap-1.5">
                                          <span class="text-base font-black font-mono text-foreground">{{ mat.consolidado?.directorPuntos50 }}</span>
                                          <span class="text-[10px] text-muted-foreground font-bold">/ 50 Pts</span>
                                          <span class="text-[10px] text-emerald-600 font-bold">({{ mat.consolidado?.directorPuntaje100 }} / 100)</span>
                                        </div>
                                        <div class="text-[9px] text-muted-foreground">
                                          Aplicado el {{ mat.consolidado?.directorFechaEvaluacion }}
                                        </div>
                                      } @else {
                                        <div class="text-xs text-amber-600 font-bold italic">Pendiente</div>
                                        <div class="text-[9px] text-muted-foreground">El director aún no aplicó el test</div>
                                      }
                                    </div>

                                    <!-- Aporte Estudiantes (50 Pts) -->
                                    <div class="space-y-1">
                                      <div class="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                        <i class="pi pi-users text-purple-600 text-[10px]"></i>
                                        <span>2. Estudiantes (Máx 50 Pts)</span>
                                      </div>
                                      @if (mat.consolidado && (mat.consolidado.totalEstudiantesEvaluaron || 0) > 0) {
                                        <div class="flex items-baseline gap-1.5">
                                          <span class="text-base font-black font-mono text-purple-600">{{ mat.consolidado.estudiantesPuntos50 }}</span>
                                          <span class="text-[10px] text-muted-foreground font-bold">/ 50 Pts</span>
                                          <span class="text-[10px] text-purple-600 font-bold">({{ mat.consolidado.estudiantesPromedioPorcentaje }}% prom.)</span>
                                        </div>
                                        <div class="text-[10px] font-bold text-foreground flex items-center gap-1">
                                          <span class="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-mono text-[10px]">
                                            {{ mat.consolidado.totalEstudiantesEvaluaron }} / {{ mat.consolidado.totalEstudiantesMatriculados }}
                                          </span>
                                          <span class="text-[9px] text-muted-foreground">estudiantes completaron el test ({{ mat.consolidado.estudiantesParticipacionPorcentaje }}%)</span>
                                        </div>
                                      } @else {
                                        <div class="text-xs text-amber-600 font-bold italic">
                                          0 / {{ mat.consolidado?.totalEstudiantesMatriculados || 0 }} estudiantes
                                        </div>
                                        <div class="text-[9px] text-muted-foreground">Aún ningún estudiante aplicó el test</div>
                                      }
                                    </div>

                                    <!-- Total Consolidado (100 Pts) -->
                                    <div class="space-y-1 bg-card p-2 rounded-lg border border-border shadow-2xs flex flex-col justify-center">
                                      <div class="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                                        <span>Total Consolidado</span>
                                        @if (obtenerEstadoRatificacion(doc, mat); as ratif) {
                                          <span [class]="ratif.estado === 'RATIFICADO' ? 'text-emerald-700 bg-emerald-50 border-emerald-300' : 'text-rose-700 bg-rose-50 border-rose-300'"
                                                class="px-1.5 py-0.2 rounded text-[9px] font-black uppercase border">
                                            {{ ratif.estado === 'RATIFICADO' ? 'RATIFICADO (>=71)' : 'NO RATIFICADO (<=70)' }}
                                          </span>
                                        }
                                      </div>
                                      <div class="flex items-baseline gap-1.5">
                                        <span class="text-lg font-black font-mono text-primary">{{ mat.consolidado?.puntajeFinal100 || 0 }}</span>
                                        <span class="text-xs text-muted-foreground font-bold">/ 100 Pts</span>
                                      </div>
                                      <div class="text-[9px] text-muted-foreground">
                                        Dir: {{ mat.consolidado?.directorPuntos50 || 0 }} + Est: {{ mat.consolidado?.estudiantesPuntos50 || 0 }}
                                      </div>
                                    </div>

                                  </div>

                                </div>
                              }
                            </div>
                          </div>
                        </td>
                      </tr>
                    }

                  }
                </tbody>
              </table>
            </div>
          }
        </div>

      }

      <!-- =================================================================== -->
      <!-- VISTA 4: HABILITACIÓN POR SEMESTRE (Director de Carrera / Admin)    -->
      <!-- =================================================================== -->
      @if (vistaActiva() === 'semestres') {

        <!-- Filtros Superiores (Sede y Carrera) -->
        <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            
            <!-- Selector de Gestión -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-calendar text-primary text-[10px]"></i> Gestión Académica
              </label>
              <select 
                [ngModel]="storage.gestionActiva()" 
                (ngModelChange)="onGestionChange($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none cursor-pointer focus:border-primary">
                <option value="II-2026">II-2026 (Gestión Activa)</option>
                <option value="I-2026">I-2026 (Anterior)</option>
                <option value="II-2025">II-2025 (Histórico)</option>
              </select>
            </div>

            <!-- Selector de Sede -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-building text-primary text-[10px]"></i> Sede Académica
              </label>
              <select 
                [ngModel]="filtroSedeCodigo" 
                (ngModelChange)="onSedeChange($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none cursor-pointer focus:border-primary">
                @for (sede of sedes(); track sede.code) {
                  <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
                }
              </select>
            </div>

            <!-- Selector de Carrera -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-graduation-cap text-primary text-[10px]"></i> Carrera Universitaria
              </label>
              <select 
                [ngModel]="filtroCarreraCodigo" 
                (ngModelChange)="onCarreraChange($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none cursor-pointer focus:border-primary">
                @for (car of carreras(); track car.careerCode) {
                  <option [value]="car.careerCode">{{ car.careerName }}</option>
                }
              </select>
            </div>

          </div>
        </div>

        <!-- Banner de Control de Habilitación de Semestres -->
        <div class="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
          <div class="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div class="max-w-2xl space-y-2">
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-purple-300 text-xs font-bold uppercase tracking-wider">
                <i class="pi pi-clock"></i>
                <span>Ventanas de Evaluación Docente · 90 Minutos</span>
              </div>
              <h3 class="text-xl sm:text-2xl font-black tracking-tight text-white">
                Habilitación por Semestre — {{ filtroCarreraNombre() }}
              </h3>
              <p class="text-xs sm:text-sm text-purple-200/90 leading-relaxed">
                Selecciona uno o varios semestres para activar la evaluación por parte de los estudiantes.
                Al habilitar, los estudiantes inscritos en las materias de esos semestres dispondrán de una ventana activa de <b>1 hora y media (90 minutos)</b>.
                Puedes renovar el tiempo o habilitar tantas veces como sea necesario.
              </p>
            </div>

            <!-- Acciones Principales -->
            @if (puedeOperar()) {
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                <button
                  type="button"
                  (click)="seleccionarTodosSemestres()"
                  class="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition-all cursor-pointer flex items-center justify-center gap-2">
                  <i class="pi pi-check-square"></i>
                  <span>Seleccionar Todos</span>
                </button>
                @if (semestresSeleccionados().size > 0) {
                  <button
                    type="button"
                    (click)="deseleccionarTodosSemestres()"
                    class="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-rose-500/30 border border-white/20 text-xs font-bold text-white transition-all cursor-pointer flex items-center justify-center gap-1.5">
                    <i class="pi pi-times"></i>
                    <span>Limpiar ({{ semestresSeleccionados().size }})</span>
                  </button>
                }
                <button
                  type="button"
                  (click)="habilitarSemestresSeleccionados()"
                  [disabled]="semestresSeleccionados().size === 0 || guardandoHabilitacion()"
                  class="px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white text-xs sm:text-sm font-black shadow-lg shadow-emerald-500/30 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                  @if (guardandoHabilitacion()) {
                    <i class="pi pi-spin pi-spinner"></i>
                    <span>Procesando...</span>
                  } @else {
                    <i class="pi pi-play"></i>
                    <span>Habilitar Seleccionados (90 min)</span>
                    @if (semestresSeleccionados().size > 0) {
                      <span class="px-2 py-0.5 rounded-full bg-white/20 text-xs font-black">
                        {{ semestresSeleccionados().size }}
                      </span>
                    }
                  }
                </button>
              </div>
            } @else {
              <div class="px-4 py-3 rounded-2xl bg-white/10 border border-white/20 text-white text-xs font-medium max-w-sm flex items-center gap-2.5">
                <i class="pi pi-shield text-sky-400 text-lg shrink-0"></i>
                <span>Vista de supervisión general. La habilitación y renovación de ventanas está reservada a Dirección de Carrera.</span>
              </div>
            }
          </div>
        </div>

        <!-- Grilla de Semestres -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="text-sm font-black uppercase tracking-wider text-foreground flex items-center gap-2">
              <i class="pi pi-th-large text-primary"></i>
              <span>Semestres Disponibles en Carrera ({{ semestresEstado().length }})</span>
            </h4>
            <span class="text-xs text-muted-foreground font-medium">
              Haz clic en la tarjeta o casilla para seleccionar los semestres
            </span>
          </div>

          @if (cargandoSemestres()) {
            <div class="p-12 text-center bg-card border border-border rounded-2xl">
              <i class="pi pi-spin pi-spinner text-3xl text-primary mb-3"></i>
              <p class="text-xs font-bold text-muted-foreground">Cargando estado de semestres...</p>
            </div>
          } @else if (semestresEstado().length === 0) {
            <div class="p-12 text-center bg-card border border-border rounded-2xl text-muted-foreground">
              <i class="pi pi-info-circle text-3xl mb-2 text-primary"></i>
              <p class="text-sm font-bold">No se encontraron semestres o materias para esta sede y carrera.</p>
            </div>
          } @else {
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              @for (sem of semestresEstado(); track sem.semestre) {
                <div
                  (click)="puedeOperar() ? toggleSeleccionSemestre(sem.semestre) : null"
                  [class]="'rounded-2xl p-5 border transition-all select-none flex flex-col justify-between relative group ' +
                    (puedeOperar() ? 'cursor-pointer ' : '') +
                    (semestresSeleccionados().has(sem.semestre) 
                      ? 'ring-2 ring-purple-600 border-purple-600 bg-purple-50/20 dark:bg-purple-950/20' 
                      : sem.activo 
                        ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20' 
                        : 'border-border bg-card')">
                  
                  <div>
                    <!-- Cabecera de Tarjeta -->
                    <div class="flex items-start justify-between gap-3 mb-3">
                      <div class="flex items-center gap-2.5">
                        @if (puedeOperar()) {
                          <input
                            type="checkbox"
                            [checked]="semestresSeleccionados().has(sem.semestre)"
                            (click)="$event.stopPropagation(); toggleSeleccionSemestre(sem.semestre)"
                            class="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 border-border cursor-pointer"
                          />
                        }
                        <span class="text-base font-black text-foreground">
                          {{ sem.semestre }}° Semestre
                        </span>
                      </div>

                      @if (sem.activo) {
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 animate-pulse">
                          <i class="pi pi-clock text-xs"></i>
                          Quedan {{ formatearSegundos(sem.segundosRestantes) }}
                        </span>
                      } @else {
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-muted text-muted-foreground border border-border">
                          <i class="pi pi-lock text-xs"></i>
                          Inactivo / Cerrado
                        </span>
                      }
                    </div>

                    <!-- Estadísticas Rápidas del Semestre -->
                    <div class="grid grid-cols-2 gap-2 p-3 bg-muted/60 dark:bg-muted/40 rounded-xl mb-4 text-center">
                      <div>
                        <span class="block text-[10px] uppercase font-bold text-muted-foreground">Materias</span>
                        <span class="text-xs font-black text-foreground">{{ sem.totalMaterias }}</span>
                      </div>
                      <div>
                        <span class="block text-[10px] uppercase font-bold text-muted-foreground">Docentes</span>
                        <span class="text-xs font-black text-foreground">{{ sem.totalDocentes }}</span>
                      </div>
                    </div>

                    <!-- Información de Expiración -->
                    <div class="text-[11px] text-muted-foreground mb-4 space-y-1">
                      @if (sem.activo && sem.expiraEn) {
                        <div class="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                          <span>Ventana válida hasta:</span>
                          <span class="font-mono font-bold">{{ sem.expiraEn | date:'HH:mm:ss' }}</span>
                        </div>
                      } @else {
                        <div class="text-muted-foreground italic">
                          <span>No hay ventana activa en este momento</span>
                        </div>
                      }
                    </div>
                  </div>

                  <!-- Botones de Acción Individual -->
                  <div class="pt-3 border-t border-border flex items-center gap-2" (click)="$event.stopPropagation()">
                    @if (puedeOperar()) {
                      @if (sem.activo) {
                        <button
                          type="button"
                          (click)="habilitarUnSemestre(sem.semestre)"
                          [disabled]="guardandoHabilitacion()"
                          class="flex-1 py-2 px-3 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer">
                          <i class="pi pi-refresh text-xs"></i>
                          <span>Renovar 90 min</span>
                        </button>
                        <button
                          type="button"
                          (click)="deshabilitarSemestre(sem.semestre)"
                          [disabled]="guardandoHabilitacion()"
                          title="Cerrar la ventana temporal inmediatamente"
                          class="py-2 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer">
                          <i class="pi pi-stop-circle text-xs"></i>
                          <span>Cerrar</span>
                        </button>
                      } @else {
                        <button
                          type="button"
                          (click)="habilitarUnSemestre(sem.semestre)"
                          [disabled]="guardandoHabilitacion()"
                          class="w-full py-2 px-3 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer">
                          <i class="pi pi-play text-xs"></i>
                          <span>Habilitar (90 min)</span>
                        </button>
                      }
                    } @else {
                      <div class="w-full py-1.5 px-3 rounded-xl bg-muted/80 text-center text-[11px] font-bold text-muted-foreground flex items-center justify-center gap-1.5">
                        <i class="pi" [class.pi-check-circle]="sem.activo" [class.pi-lock]="!sem.activo" [class.text-emerald-500]="sem.activo"></i>
                        <span>{{ sem.activo ? 'Ventana Habilitada (Supervisión)' : 'Ventana Inactiva' }}</span>
                      </div>
                    }
                  </div>

                </div>
              }
            </div>
          }
        </div>

      }

      <!-- =================================================================== -->
      <!-- VISTA 3: SEGUIMIENTO DE EVALUACIÓN ESTUDIANTIL                     -->
      <!-- =================================================================== -->
      @if (vistaActiva() === 'estudiantes') {

        <!-- Filtros Superiores -->
        <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            
            <!-- Selector de Gestión -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-calendar text-primary text-[10px]"></i> Gestión Académica
              </label>
              <select 
                [ngModel]="storage.gestionActiva()" 
                (ngModelChange)="onGestionChange($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none cursor-pointer focus:border-primary">
                <option value="II-2026">II-2026 (Gestión Activa)</option>
              </select>
            </div>

            <!-- Selector de Sede -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-map-marker text-primary text-[10px]"></i> Sede Académica
              </label>
              <select 
                [ngModel]="filtroSedeCodigo" 
                (ngModelChange)="onSedeChange($event)"
                [disabled]="cargandoSedes()"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary disabled:opacity-50">
                @if (cargandoSedes()) {
                  <option value="">Cargando sedes...</option>
                } @else {
                  @for (sede of sedes(); track sede.branchOfficeId) {
                    <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
                  }
                }
              </select>
            </div>

            <!-- Selector de Carrera -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-graduation-cap text-primary text-[10px]"></i> Carrera
              </label>
              <select 
                [ngModel]="filtroCarreraCodigo" 
                (ngModelChange)="onCarreraChange($event)"
                [disabled]="cargandoCarreras() || !filtroSedeCodigo"
                class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary disabled:opacity-50">
                @if (cargandoCarreras()) {
                  <option value="">Cargando carreras...</option>
                } @else {
                  @for (carrera of carreras(); track carrera.careerId) {
                    <option [value]="carrera.careerCode">{{ carrera.careerName }} ({{ carrera.careerCode }})</option>
                  }
                }
              </select>
            </div>

            <!-- Buscador de Estudiante -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-search text-primary text-[10px]"></i> Buscar Estudiante o Código
              </label>
              <div class="relative">
                <i class="pi pi-search absolute left-3 top-2.5 text-muted-foreground text-xs"></i>
                <input 
                  type="text" 
                  [ngModel]="busquedaEstudiante()" 
                  (ngModelChange)="busquedaEstudiante.set($event)"
                  placeholder="Ej: 1108180, Bonifaz, Alex..."
                  class="w-full bg-muted/70 border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60" />
              </div>
            </div>

          </div>

          <!-- Píldoras de Filtro de Estado -->
          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mr-1">
                Estado Evaluación:
              </span>
              <button 
                type="button" 
                (click)="filtroEstadoEstudiante.set('todos')"
                [class]="filtroEstadoEstudiante() === 'todos' ? 'bg-primary text-primary-foreground font-black' : 'bg-muted text-muted-foreground hover:text-foreground'"
                class="px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer">
                Todos ({{ metricasEstudiantes().total }})
              </button>
              <button 
                type="button" 
                (click)="filtroEstadoEstudiante.set('completados')"
                [class]="filtroEstadoEstudiante() === 'completados' ? 'bg-emerald-600 text-white font-black' : 'bg-muted text-muted-foreground hover:text-foreground'"
                class="px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer">
                Completados 100% ({{ metricasEstudiantes().completados }})
              </button>
              <button 
                type="button" 
                (click)="filtroEstadoEstudiante.set('en_progreso')"
                [class]="filtroEstadoEstudiante() === 'en_progreso' ? 'bg-blue-600 text-white font-black' : 'bg-muted text-muted-foreground hover:text-foreground'"
                class="px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer">
                En Progreso ({{ metricasEstudiantes().enProgreso }})
              </button>
              <button 
                type="button" 
                (click)="filtroEstadoEstudiante.set('pendientes')"
                [class]="filtroEstadoEstudiante() === 'pendientes' ? 'bg-amber-600 text-white font-black' : 'bg-muted text-muted-foreground hover:text-foreground'"
                class="px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer">
                Sin Evaluar ({{ metricasEstudiantes().pendientes }})
              </button>
            </div>

            <div class="text-[11px] text-muted-foreground font-bold flex items-center gap-1.5">
              <i class="pi pi-link text-purple-600"></i>
              <span>Link Estudiantil: <code class="bg-muted px-1.5 py-0.5 rounded text-foreground font-mono">/evaluacion-estudiantil</code></span>
            </div>
          </div>
        </div>

        <!-- Tarjetas Estadísticas de Avance Estudiantil -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-center justify-between">
            <div>
              <div class="text-2xl font-black font-mono text-foreground">{{ metricasEstudiantes().total }}</div>
              <div class="text-xs text-muted-foreground font-bold">Total Estudiantes Carrera</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-lg">
              <i class="pi pi-users"></i>
            </div>
          </div>

          <div class="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-center justify-between">
            <div>
              <div class="text-2xl font-black font-mono text-emerald-600">{{ metricasEstudiantes().completados }}</div>
              <div class="text-xs text-muted-foreground font-bold">Evaluación Completa (100%)</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center text-lg">
              <i class="pi pi-check-circle"></i>
            </div>
          </div>

          <div class="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-center justify-between">
            <div>
              <div class="text-2xl font-black font-mono text-blue-600">{{ metricasEstudiantes().enProgreso }}</div>
              <div class="text-xs text-muted-foreground font-bold">En Progreso de Evaluación</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center text-lg">
              <i class="pi pi-sync"></i>
            </div>
          </div>

          <div class="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-center justify-between">
            <div>
              <div class="text-2xl font-black font-mono text-amber-600">{{ metricasEstudiantes().pendientes }}</div>
              <div class="text-xs text-muted-foreground font-bold">Sin Evaluar (0%)</div>
            </div>
            <div class="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center text-lg">
              <i class="pi pi-clock"></i>
            </div>
          </div>
        </div>

        <!-- Tabla de Estudiantes y Avance -->
        <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          @if (cargandoEstudiantes()) {
            <div class="p-12 text-center text-muted-foreground">
              <i class="pi pi-spin pi-spinner text-3xl text-primary mb-3 block"></i>
              <p class="text-xs font-bold">Cargando nómina de estudiantes y avance académico...</p>
            </div>
          } @else if (estudiantesFiltrados().length === 0) {
            <div class="p-12 text-center text-muted-foreground">
              <i class="pi pi-info-circle text-3xl mb-2 block"></i>
              <p class="text-xs font-bold">No se encontraron estudiantes para los filtros seleccionados.</p>
            </div>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-border bg-muted/40 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    <th class="p-3.5 text-center w-12">#</th>
                    <th class="p-3.5">Estudiante</th>
                    <th class="p-3.5 text-center">Materias Inscritas</th>
                    <th class="p-3.5 text-center">Avance de Evaluación</th>
                    <th class="p-3.5 text-center">Estado</th>
                    <th class="p-3.5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border text-xs">
                  @for (est of estudiantesFiltrados(); track est.estudianteCodigo; let idx = $index) {
                    <tr class="hover:bg-muted/30 transition-colors">
                      <td class="p-3.5 text-center font-mono font-bold text-muted-foreground">{{ idx + 1 }}</td>
                      <td class="p-3.5">
                        <div class="font-bold text-foreground text-xs">{{ est.estudianteNombre }}</div>
                        <div class="text-[11px] text-muted-foreground font-mono">
                          C.I. / Cód: <span class="text-primary font-bold">{{ est.estudianteCodigo }}</span>
                        </div>
                      </td>
                      <td class="p-3.5 text-center font-bold text-muted-foreground">
                        {{ est.totalMaterias }} materias
                      </td>
                      <td class="p-3.5 text-center">
                        <div class="flex flex-col items-center gap-1 max-w-[200px] mx-auto">
                          <span class="text-xs font-black font-mono"
                                [class]="est.porcentajeAvance === 100 ? 'text-emerald-600' : (est.porcentajeAvance > 0 ? 'text-blue-600' : 'text-amber-600')">
                            {{ est.materiasEvaluadas }} de {{ est.totalMaterias }} ({{ est.porcentajeAvance }}%)
                          </span>
                          <div class="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                            <div class="h-1.5 rounded-full transition-all"
                                 [style.width.%]="est.porcentajeAvance"
                                 [class]="est.porcentajeAvance === 100 ? 'bg-emerald-500' : (est.porcentajeAvance > 0 ? 'bg-blue-500' : 'bg-amber-400')">
                            </div>
                          </div>
                        </div>
                      </td>
                      <td class="p-3.5 text-center">
                        @if (est.totalMaterias > 0 && est.materiasEvaluadas === est.totalMaterias) {
                          <span class="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                            Completado
                          </span>
                        } @else if (est.materiasEvaluadas > 0) {
                          <span class="px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-bold text-[10px]">
                            En Progreso
                          </span>
                        } @else {
                          <span class="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px]">
                            Pendiente
                          </span>
                        }
                      </td>
                      <td class="p-3.5 text-right">
                        <button
                          type="button"
                          (click)="verMateriasEstudiante(est)"
                          class="px-3 py-1.5 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs">
                          <i class="pi pi-list text-xs"></i>
                          <span>Ver Materias ({{ est.materiasEvaluadas }}/{{ est.totalMaterias }})</span>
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

      <!-- =================================================================== -->
      <!-- VISTA 2: GESTOR DE TESTS E INSTRUMENTOS (ADMIN)                    -->
      <!-- =================================================================== -->
      @if (vistaActiva() === 'instrumentos' && esAdminOResponsable()) {
        <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden space-y-4 p-5">
          <div class="flex items-center justify-between border-b border-border pb-4">
            <div>
              <h3 class="text-base font-black text-foreground">Instrumentos de Evaluación Docente</h3>
              <p class="text-xs text-muted-foreground">
                Configura los instrumentos oficiales. <strong>Solo 1 test puede estar en VIGENCIA</strong> en todo el sistema.
              </p>
            </div>
            <button 
              type="button" 
              (click)="crearNuevoInstrumento()"
              class="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-2 shadow-xs hover:bg-primary/90 transition-all">
              <i class="pi pi-plus"></i>
              <span>Nuevo Instrumento</span>
            </button>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-border bg-muted/40 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                  <th class="p-3.5">Código</th>
                  <th class="p-3.5">Título del Instrumento</th>
                  <th class="p-3.5 text-center">Estado de Vigencia</th>
                  <th class="p-3.5 text-center">Criterios</th>
                  <th class="p-3.5 text-center">Escala</th>
                  <th class="p-3.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody class="divide-y border-border text-xs">
                @for (inst of instrumentos(); track inst.id) {
                  <tr class="hover:bg-muted/20 transition-colors">
                    
                    <td class="p-3.5 font-mono font-bold text-primary">{{ inst.codigo }}</td>
                    
                    <td class="p-3.5">
                      <div class="font-bold text-foreground">{{ inst.titulo }}</div>
                      <div class="text-[11px] text-muted-foreground line-clamp-1">{{ inst.descripcion }}</div>
                    </td>

                    <td class="p-3.5 text-center">
                      @if (inst.estado === 'VIGENTE') {
                        <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-800 shadow-2xs">
                          <i class="pi pi-check-circle text-emerald-600"></i> En Vigencia Oficial
                        </span>
                      } @else if (inst.estado === 'HISTORICO') {
                        <span class="inline-flex items-center gap-1 rounded-full bg-muted border border-border px-2.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                          Histórico
                        </span>
                      } @else {
                        <span class="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                          Borrador
                        </span>
                      }
                    </td>

                    <td class="p-3.5 text-center font-bold text-foreground">
                      {{ inst.totalCriterios }} indicadores
                    </td>

                    <td class="p-3.5 text-center text-muted-foreground">
                      {{ inst.escalaMin }} a {{ inst.escalaMax }}
                    </td>

                    <td class="p-3.5 text-right">
                      <button 
                        type="button" 
                        (click)="verCriteriosInstrumento(inst)"
                        class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold text-xs inline-flex items-center gap-1 transition-colors mr-1 cursor-pointer shadow-2xs">
                        <i class="pi pi-eye text-primary"></i>
                        <span>Ver Criterios</span>
                      </button>
                      <button 
                        type="button" 
                        (click)="duplicarInstrumento(inst)"
                        title="Duplicar este instrumento para crear una nueva versión"
                        class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold text-xs inline-flex items-center gap-1 transition-colors mr-1 cursor-pointer shadow-2xs">
                        <i class="pi pi-copy text-amber-600"></i>
                        <span>Duplicar</span>
                      </button>
                      @if (inst.estado !== 'VIGENTE') {
                        <button 
                          type="button" 
                          (click)="ponerEnVigencia(inst)"
                          class="px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs inline-flex items-center gap-1.5 transition-colors">
                          <i class="pi pi-check"></i>
                          <span>Poner en Vigencia</span>
                        </button>
                      } @else {
                        <span class="text-xs font-bold text-emerald-700 italic">Activo actualmente</span>
                      }
                    </td>

                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- VISTA 3: REPORTES DE RATIFICACIÓN DOCENTE POR MATERIA               -->
      <!-- =================================================================== -->
      @if (vistaActiva() === 'ratificaciones') {
        <div class="space-y-5">

          <!-- Tarjeta de Gobernanza de Validación (Admin y Vicerrector) -->
          @if (esAdminOVicerrector()) {
            <div class="bg-primary/5 border border-primary/20 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-xs">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
                  <i class="pi pi-sliders-h text-base"></i>
                </div>
                <div>
                  <h4 class="text-xs font-black text-foreground uppercase tracking-wider flex items-center gap-2">
                    <span>Gobernanza de Ventanas de Validación</span>
                    <span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-primary/20 text-primary">ADMIN / VICERRECTORADO</span>
                  </h4>
                  <p class="text-[11px] text-muted-foreground mt-0.5 m-0">
                    Control centralizado para habilitar o restringir el registro de validaciones y observaciones por rol.
                  </p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <!-- Switch Director de Carrera -->
                <button 
                  type="button" 
                  (click)="toggleVentanaDirectorCarrera()"
                  [disabled]="guardandoVentanas()"
                  [class]="ventanasValidacion()?.validacionDirectorCarreraHabilitada !== false ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700' : 'bg-muted hover:bg-muted/80 text-muted-foreground border-border'"
                  class="text-xs font-bold px-3 py-1.5 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs">
                  <i [class]="ventanasValidacion()?.validacionDirectorCarreraHabilitada !== false ? 'pi pi-check' : 'pi pi-lock'" class="text-xs"></i>
                  <span>Dir. Carrera: {{ ventanasValidacion()?.validacionDirectorCarreraHabilitada !== false ? 'Habilitado' : 'Deshabilitado' }}</span>
                </button>

                <!-- Switch Dirección Académica -->
                <button 
                  type="button" 
                  (click)="toggleVentanaDirectorAcademico()"
                  [disabled]="guardandoVentanas()"
                  [class]="ventanasValidacion()?.validacionDirectorAcademicoHabilitada !== false ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700' : 'bg-muted hover:bg-muted/80 text-muted-foreground border-border'"
                  class="text-xs font-bold px-3 py-1.5 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs">
                  <i [class]="ventanasValidacion()?.validacionDirectorAcademicoHabilitada !== false ? 'pi pi-check' : 'pi pi-lock'" class="text-xs"></i>
                  <span>Dir. Académica: {{ ventanasValidacion()?.validacionDirectorAcademicoHabilitada !== false ? 'Habilitado' : 'Deshabilitado' }}</span>
                </button>

                <!-- Botón Cerrar Período y Generar Versión -->
                <button
                  type="button"
                  (click)="abrirModalCerrarPeriodoCorte()"
                  [disabled]="guardandoVentanas() || cerrandoPeriodoCorte()"
                  class="text-xs font-bold px-3 py-1.5 rounded-xl border border-rose-700 bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs disabled:opacity-50"
                  title="Cerrar ventanas de Dir. Carrera y Dir. Académica y generar reporte versionado (v1, v2...) para las carreras con cambios">
                  <i class="pi pi-history text-xs"></i>
                  <span>Cerrar Período y Generar Versión</span>
                </button>

                <!-- Botón Ver Reportes de Versión -->
                <button
                  type="button"
                  (click)="abrirModalHistorialCortes()"
                  class="text-xs font-bold px-3 py-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                  title="Consultar y descargar reportes de versión (v1, v2...)">
                  <i class="pi pi-folder-open text-xs"></i>
                  <span>Reportes de Versión</span>
                </button>
              </div>
            </div>
          }

          <!-- Filtros de Ratificación y Partes -->
          <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
            <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 class="text-base font-black text-foreground flex items-center gap-2">
                  <i class="pi pi-check-circle text-emerald-600"></i>
                  <span>Reporte de Docentes Ratificados y No Ratificados por Materia</span>
                </h3>
                <p class="text-xs text-muted-foreground mt-0.5">
                  Regla Institucional: Nota consolidada <strong>&ge; 71 pts</strong> (Estudiantes 50 + Director 50) = <strong>RATIFICADO</strong> en la materia. Nota <strong>&le; 70 pts</strong> = <strong>NO RATIFICADO</strong>.
                </p>
              </div>

              <!-- Botones de Acción y Validación -->
              <div class="flex flex-wrap items-center gap-2">
                <!-- Partes de Talento Humano -->
                <div class="inline-flex items-center gap-1 bg-muted/60 border border-border rounded-xl p-1">
                  <span class="text-[10px] font-black uppercase text-muted-foreground px-2 hidden sm:inline">Partes Talento:</span>
                  <button
                    type="button"
                    (click)="descargarParteTalento('RATIFICADOS')"
                    [disabled]="ratificacionesFiltradas().length === 0"
                    title="Descargar Parte de Ratificados (Excel)"
                    class="bg-card hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-[11px] py-1 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50">
                    <i class="pi pi-check-circle text-[10px]"></i>
                    <span>Ratificados</span>
                  </button>
                  <button
                    type="button"
                    (click)="descargarParteTalento('OBSERVADOS')"
                    [disabled]="ratificacionesFiltradas().length === 0"
                    title="Descargar Parte de Reasignados / Observados (Excel)"
                    class="bg-card hover:bg-amber-50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold text-[11px] py-1 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50">
                    <i class="pi pi-exclamation-triangle text-[10px]"></i>
                    <span>Reasignados</span>
                  </button>
                  <button
                    type="button"
                    (click)="descargarParteTalento('ACEFALIAS')"
                    [disabled]="ratificacionesFiltradas().length === 0"
                    title="Descargar Parte de Materias Acéfalas (Excel)"
                    class="bg-card hover:bg-rose-50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold text-[11px] py-1 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50">
                    <i class="pi pi-question-circle text-[10px]"></i>
                    <span>Acéfalas</span>
                  </button>
                </div>

                <!-- Excel General y PDF General -->
                <button
                  type="button"
                  (click)="descargarReporteRatificacionesExcel()"
                  [disabled]="ratificacionesFiltradas().length === 0"
                  class="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-xs py-2 px-3 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50">
                  <i class="pi pi-file-excel text-emerald-600"></i>
                  <span>Excel General</span>
                </button>
                <button
                  type="button"
                  (click)="descargarReporteRatificacionesPdf()"
                  [disabled]="ratificacionesFiltradas().length === 0"
                  class="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold text-xs py-2 px-3 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50">
                  <i class="pi pi-file-pdf text-rose-600"></i>
                  <span>PDF General</span>
                </button>

                @if (filtroCarreraCodigo && (puedeEditarValidacion('DIRECTOR_CARRERA') || puedeEditarValidacion('DIRECTOR_ACADEMICO') || puedeEditarValidacion('VICERRECTOR_INSTITUCIONAL'))) {
                  <div class="inline-flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-1">
                    <span class="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 px-1.5 hidden md:inline">Validar Carrera:</span>
                    @if (puedeEditarValidacion('DIRECTOR_CARRERA')) {
                      <button
                        type="button"
                        (click)="validarTodaLaCarrera('DIRECTOR_CARRERA')"
                        [disabled]="validandoCarrera() || ratificaciones().length === 0"
                        title="Marcar como VALIDADO toda la carrera por Director de Carrera (respeta las observadas)"
                        class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] py-1 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50">
                        <i class="pi pi-check-square text-[10px]"></i>
                        <span>Dir. Carrera</span>
                      </button>
                    }
                    @if (puedeEditarValidacion('DIRECTOR_ACADEMICO')) {
                      <button
                        type="button"
                        (click)="validarTodaLaCarrera('DIRECTOR_ACADEMICO')"
                        [disabled]="validandoCarrera() || ratificaciones().length === 0"
                        title="Marcar como VALIDADO toda la carrera por Dirección Académica (respeta las observadas)"
                        class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] py-1 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50">
                        <i class="pi pi-check-square text-[10px]"></i>
                        <span>Dir. Académica</span>
                      </button>
                    }
                    @if (puedeEditarValidacion('VICERRECTOR_INSTITUCIONAL')) {
                      <button
                        type="button"
                        (click)="validarTodaLaCarrera('VICERRECTOR_INSTITUCIONAL')"
                        [disabled]="validandoCarrera() || ratificaciones().length === 0"
                        title="Marcar como VALIDADO toda la carrera por Vicerrectorado Institucional (respeta las observadas)"
                        class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] py-1 px-2.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50">
                        <i class="pi pi-check-square text-[10px]"></i>
                        <span>Vicerrectorado</span>
                      </button>
                    }
                  </div>
                }

                <button 
                  type="button" 
                  (click)="cargarRatificaciones()"
                  [disabled]="cargandoRatificaciones()"
                  class="bg-card border border-border hover:bg-muted text-foreground font-bold text-xs py-2 px-3 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer">
                  <i [class]="cargandoRatificaciones() ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'" class="text-xs"></i>
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            <!-- Controles de Filtro -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <!-- Gestión -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Gestión
                </label>
                <select 
                  [ngModel]="storage.gestionActiva()" 
                  (ngModelChange)="onGestionChange($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none focus:border-primary">
                  <option value="II-2026">II-2026 (Activa)</option>
                  <option value="I-2026">I-2026</option>
                  <option value="II-2025">II-2025</option>
                </select>
              </div>

              <!-- Sede -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Sede
                </label>
                <select 
                  [ngModel]="filtroSedeCodigo" 
                  (ngModelChange)="onSedeChange($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="">Todas las Sedes</option>
                  @for (sede of sedes(); track sede.branchOfficeId) {
                    <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
                  }
                </select>
              </div>

              <!-- Carrera -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Carrera
                </label>
                <select 
                  [ngModel]="filtroCarreraCodigo" 
                  (ngModelChange)="onCarreraChange($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="">Todas las Carreras</option>
                  @for (carrera of carreras(); track carrera.careerId) {
                    <option [value]="carrera.careerCode">{{ carrera.careerName }}</option>
                  }
                </select>
              </div>

              <!-- Filtro de Estado Ratificación -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Estado de Ratificación
                </label>
                <select 
                  [ngModel]="filtroRatificacionEstado()" 
                  (ngModelChange)="filtroRatificacionEstado.set($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="TODOS">Todos los Estados</option>
                  <option value="RATIFICADO">Solo Ratificados (&ge; 71 pts)</option>
                  <option value="NO_RATIFICADO">Solo No Ratificados (&le; 70 pts)</option>
                  <option value="MODIFICADO">Modificados Manualmente</option>
                </select>
              </div>

              <!-- Filtro de Observaciones Multinivel -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Observaciones
                </label>
                <select 
                  [ngModel]="filtroObservaciones()" 
                  (ngModelChange)="filtroObservaciones.set($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="TODOS">Todas las Observaciones</option>
                  <option value="SIN_OBSERVACIONES">100% Validadas (Sin Obs.)</option>
                  <option value="CON_OBSERVACIONES">Con Observaciones</option>
                  <option value="OBSERVADO_DIRECTOR_CARRERA">Observado: Dir. Carrera</option>
                  <option value="OBSERVADO_DIRECTOR_ACADEMICO">Observado: Dir. Académico</option>
                  <option value="OBSERVADO_VICERRECTORADO">Observado: Vicerrectorado</option>
                </select>
              </div>

              <!-- Filtro de Cobertura (Asignadas / Acéfalas) -->
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Cobertura
                </label>
                <select 
                  [ngModel]="filtroCobertura()" 
                  (ngModelChange)="filtroCobertura.set($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="TODAS">Todas las Materias</option>
                  <option value="ASIGNADAS">Solo con Docente</option>
                  <option value="ACEFALAS">Solo Acéfalas (Vacantes)</option>
                </select>
              </div>
            </div>

            <!-- Fila secundaria: Plan Curricular, Tipo, Búsqueda, Sobrecarga, Columnas y Selector de Vista -->
            <div class="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-1">
              <div class="flex flex-wrap items-center gap-2 flex-1">
                <!-- Plan Curricular -->
                <select
                  [ngModel]="filtroPlanCurricularRat()"
                  (ngModelChange)="filtroPlanCurricularRat.set($event)"
                  title="Filtrar por Plan Curricular"
                  class="bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="TODOS">Todos los Planes</option>
                  @for (plan of planesCurricularesRatificacion(); track plan) {
                    <option [value]="plan">Plan {{ plan }}</option>
                  }
                </select>

                <!-- Tipo de Materia -->
                <select
                  [ngModel]="filtroTipoMateriaRat()"
                  (ngModelChange)="filtroTipoMateriaRat.set($event)"
                  title="Filtrar por Tipo de Materia"
                  class="bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="TODOS">Todos los Tipos</option>
                  <option value="TEORICO">Teórico</option>
                  <option value="PRACTICO">Práctico</option>
                  <option value="TEORICO_PRACTICO">Teórico-Práctico</option>
                </select>

                <!-- Búsqueda -->
                <div class="relative flex-1 min-w-[220px]">
                  <i class="pi pi-search absolute left-3 top-2.5 text-muted-foreground text-xs"></i>
                  <input 
                    type="text" 
                    [ngModel]="busquedaRatificacion()" 
                    (ngModelChange)="busquedaRatificacion.set($event)"
                    placeholder="Buscar por docente, C.I., asignatura o código..." 
                    class="w-full bg-muted/70 border border-border rounded-xl pl-8 pr-3 py-2 text-xs text-foreground outline-none focus:border-primary" />
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <!-- Toggle Sobrecarga Docente (>2 materias) -->
                <button 
                  type="button" 
                  (click)="filtroSobrecarga.set(!filtroSobrecarga())"
                  [class]="filtroSobrecarga() ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600 shadow-xs' : 'bg-muted/70 hover:bg-muted text-muted-foreground border-border'"
                  class="px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0">
                  <i class="pi pi-exclamation-triangle text-xs"></i>
                  <span>Sobrecarga (>2)</span>
                  @if (kpisRatificacion().conSobrecarga > 0) {
                    <span class="px-1.5 py-0.2 rounded-full text-[10px] font-black"
                          [class]="filtroSobrecarga() ? 'bg-white/30 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-400'">
                      {{ kpisRatificacion().conSobrecarga }}
                    </span>
                  }
                </button>

                <!-- Botón Configurar Columnas -->
                <div class="relative">
                  <button
                    type="button"
                    (click)="mostrarConfigColumnas.set(!mostrarConfigColumnas())"
                    class="px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer">
                    <i class="pi pi-sliders-h text-xs text-primary"></i>
                    <span>Columnas</span>
                  </button>
                  @if (mostrarConfigColumnas()) {
                    <div class="absolute right-0 mt-2 w-60 bg-card border border-border rounded-xl shadow-xl p-3 z-40 space-y-1.5">
                      <div class="flex items-center justify-between pb-1.5 border-b border-border">
                        <span class="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Columnas Visibles</span>
                        <button type="button" (click)="mostrarConfigColumnas.set(false)" class="text-muted-foreground hover:text-foreground cursor-pointer">
                          <i class="pi pi-times text-[10px]"></i>
                        </button>
                      </div>
                      @for (col of [
                        { key: 'docente', label: 'Docente' },
                        { key: 'sedeCarrera', label: 'Sede / Carrera / Sem.' },
                        { key: 'planCurricular', label: 'Plan Curricular' },
                        { key: 'asignatura', label: 'Asignatura' },
                        { key: 'tipoMateria', label: 'Tipo (Teórica/Práctica)' },
                        { key: 'notaDirector', label: 'Nota Director' },
                        { key: 'notaEstudiantes', label: 'Nota Estudiantes' },
                        { key: 'notaFinal', label: 'Nota Final' },
                        { key: 'estado', label: 'Estado Ratificación' },
                        { key: 'observaciones', label: 'Observaciones Multinivel' },
                        { key: 'acciones', label: 'Acciones' }
                      ]; track col.key) {
                        <label class="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-muted/60 cursor-pointer text-xs text-foreground">
                          <input
                            type="checkbox"
                            [checked]="columnasRatificacion()[col.key]"
                            (change)="toggleColumnaRatificacion(col.key)"
                            class="rounded border-border text-primary focus:ring-primary" />
                          <span>{{ col.label }}</span>
                        </label>
                      }
                    </div>
                  }
                </div>

                <!-- Selector de Modo de Vista -->
                <div class="inline-flex items-center p-1 rounded-xl bg-muted/70 border border-border">
                  <button
                    type="button"
                    (click)="modoVistaRatificaciones.set('tabla')"
                    [class]="modoVistaRatificaciones() === 'tabla' ? 'bg-card text-primary shadow-xs font-black' : 'text-muted-foreground hover:text-foreground font-bold'"
                    class="px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-all cursor-pointer">
                    <i class="pi pi-table text-xs"></i>
                    <span>Lista de grupos</span>
                  </button>
                  <button
                    type="button"
                    (click)="modoVistaRatificaciones.set('curricular')"
                    [class]="modoVistaRatificaciones() === 'curricular' ? 'bg-card text-primary shadow-xs font-black' : 'text-muted-foreground hover:text-foreground font-bold'"
                    class="px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-all cursor-pointer">
                    <i class="pi pi-sitemap text-xs"></i>
                    <span>Plan Curricular</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- KPIs de Ratificación -->
            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
              <div class="bg-muted/30 border border-border rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">Materias Totales</span>
                <span class="text-xl font-black text-foreground">{{ kpisRatificacion().total }}</span>
              </div>
              <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">Docentes Ratificados</span>
                <span class="text-xl font-black text-emerald-600">{{ kpisRatificacion().ratificados }}</span>
                <span class="text-[10px] text-emerald-700 font-bold ml-1">({{ kpisRatificacion().pctRatificados }}%)</span>
              </div>
              <div class="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400 block">No Ratificados</span>
                <span class="text-xl font-black text-rose-600">{{ kpisRatificacion().noRatificados }}</span>
                <span class="text-[10px] text-rose-700 font-bold ml-1">({{ kpisRatificacion().pctNoRatificados }}%)</span>
              </div>
              <div class="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 block">Materias Acéfalas</span>
                <span class="text-xl font-black text-amber-600">{{ kpisRatificacion().acefalas }}</span>
              </div>
              <div class="bg-purple-500/10 border border-purple-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-purple-700 dark:text-purple-400 block">Con Observaciones</span>
                <span class="text-xl font-black text-purple-600">{{ kpisRatificacion().conObservaciones }}</span>
              </div>
              <div class="bg-orange-500/10 border border-orange-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-orange-700 dark:text-orange-400 block">Sobrecarga (>2 mat)</span>
                <span class="text-xl font-black text-orange-600">{{ kpisRatificacion().conSobrecarga }}</span>
              </div>
            </div>
          </div>

          <!-- Tabla de Resultados de Ratificación por Materia -->
          <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            @if (cargandoRatificaciones()) {
              <div class="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <i class="pi pi-spin pi-spinner text-primary text-base"></i>
                <span>Cargando resultados de ratificación...</span>
              </div>
            } @else if (ratificacionesFiltradas().length === 0) {
              <div class="py-12 text-center text-xs text-muted-foreground">
                <i class="pi pi-inbox text-3xl text-muted-foreground/50 block mb-2"></i>
                No se encontraron registros de ratificación para los filtros seleccionados.
              </div>
            } @else {
              @if (ordenRatificaciones().length > 0) {
                <div class="px-4 py-2 bg-primary/5 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-black uppercase text-primary flex items-center gap-1">
                      <i class="pi pi-sort-alt text-[10px]"></i> Orden activo (Prioridad):
                    </span>
                    @for (regla of ordenRatificaciones(); track regla.columna; let i = $index) {
                      <button
                        type="button"
                        (click)="alternarOrdenColumna(regla.columna)"
                        title="Click para invertir dirección o quitar"
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-card border border-primary/30 text-foreground font-bold hover:border-primary cursor-pointer transition-colors">
                        <span class="w-4 h-4 rounded-full bg-primary text-primary-foreground text-[9px] font-black inline-flex items-center justify-center">{{ i + 1 }}</span>
                        <span>{{ nombreColumnaOrden(regla.columna) }}</span>
                        <i [class]="regla.dir === 'asc' ? 'pi pi-arrow-up text-[9px] text-primary' : 'pi pi-arrow-down text-[9px] text-primary'"></i>
                      </button>
                    }
                  </div>
                  <button
                    type="button"
                    (click)="limpiarOrdenRatificaciones()"
                    class="text-[10px] font-bold text-rose-600 hover:underline flex items-center gap-1 cursor-pointer">
                    <i class="pi pi-times text-[9px]"></i> Limpiar orden
                  </button>
                </div>
              }
              @if (modoVistaRatificaciones() === 'tabla') {
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse text-xs">
                  <thead class="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                    <tr>
                      @if (columnasRatificacion()['docente']) {
                      <th (click)="alternarOrdenColumna('docente')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center gap-1.5">
                          <span>Docente</span>
                          @if (obtenerInfoOrden('docente'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['sedeCarrera']) {
                      <th (click)="alternarOrdenColumna('sedeCarrera')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center gap-1.5">
                          <span>Sede / Carrera</span>
                          @if (obtenerInfoOrden('sedeCarrera'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['planCurricular']) {
                      <th class="p-3.5 text-center">Plan</th>
                      }
                      @if (columnasRatificacion()['asignatura']) {
                      <th (click)="alternarOrdenColumna('asignatura')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center gap-1.5">
                          <span>Asignatura</span>
                          @if (obtenerInfoOrden('asignatura'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['tipoMateria']) {
                      <th class="p-3.5 text-center">Tipo</th>
                      }
                      @if (columnasRatificacion()['notaDirector']) {
                      <th (click)="alternarOrdenColumna('notaDirector')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 text-center cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center justify-center gap-1.5">
                          <span>Nota Director<br><span class="text-[9px] font-normal text-muted-foreground">(Máx. 50 pts)</span></span>
                          @if (obtenerInfoOrden('notaDirector'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['notaEstudiantes']) {
                      <th (click)="alternarOrdenColumna('notaEstudiantes')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 text-center cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center justify-center gap-1.5">
                          <span>Nota Estudiantes<br><span class="text-[9px] font-normal text-muted-foreground">(Máx. 50 pts)</span></span>
                          @if (obtenerInfoOrden('notaEstudiantes'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['notaFinal']) {
                      <th (click)="alternarOrdenColumna('notaFinal')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 text-center cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center justify-center gap-1.5">
                          <span>Nota Final<br><span class="text-[9px] font-normal text-muted-foreground">(Máx. 100 pts)</span></span>
                          @if (obtenerInfoOrden('notaFinal'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['estado']) {
                      <th (click)="alternarOrdenColumna('estado')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 text-center cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center justify-center gap-1.5">
                          <span>Estado Ratificación</span>
                          @if (obtenerInfoOrden('estado'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['observaciones']) {
                      <th (click)="alternarOrdenColumna('observaciones')" title="Click para ordenar (Asc / Desc / Quitar)" class="p-3.5 text-center cursor-pointer select-none hover:bg-muted/80 transition-colors">
                        <div class="inline-flex items-center justify-center gap-1.5">
                          <span>Observaciones Multinivel</span>
                          @if (obtenerInfoOrden('observaciones'); as ord) {
                            <i [class]="ord.dir === 'asc' ? 'pi pi-sort-amount-up-alt text-primary' : 'pi pi-sort-amount-down text-primary'"></i>
                            <span class="w-3.5 h-3.5 rounded-full bg-primary text-primary-foreground text-[8px] font-black inline-flex items-center justify-center">{{ ord.prioridad }}</span>
                          } @else {
                            <i class="pi pi-sort-alt opacity-30 text-[10px]"></i>
                          }
                        </div>
                      </th>
                      }
                      @if (columnasRatificacion()['acciones']) {
                      <th class="p-3.5 text-right">Acciones</th>
                      }
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    @for (r of ratificacionesFiltradas(); track r.id) {
                      <tr [class]="r.acefala ? 'bg-rose-500/5 hover:bg-muted/20 transition-colors' : 'hover:bg-muted/20 transition-colors'">
                        <!-- Docente -->
                        @if (columnasRatificacion()['docente']) {
                        <td class="p-3.5 font-bold text-foreground">
                          @if (r.acefala) {
                            <div class="text-rose-600 dark:text-rose-400 font-extrabold flex items-center gap-1.5">
                              <i class="pi pi-exclamation-circle text-xs"></i>
                              <span>SIN DOCENTE ASIGNADO</span>
                            </div>
                            <div class="text-[10px] text-muted-foreground font-normal">Materia en pensum sin grupo activo</div>
                          } @else {
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span>{{ r.docenteNombre }}</span>
                              @if (r.tieneSobrecarga) {
                                <span class="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[9px] font-black tracking-tight"
                                      title="Docente con más de 2 materias asignadas en esta gestión">
                                  ⚠️ {{ r.totalAsignaturasDocente }} Asignaturas
                                </span>
                              }
                            </div>
                            @if (r.docenteCi) {
                              <div class="text-[10px] font-mono text-muted-foreground font-normal">CI: {{ r.docenteCi }}</div>
                            }
                          }
                        </td>
                        }

                        <!-- Sede / Carrera -->
                        @if (columnasRatificacion()['sedeCarrera']) {
                        <td class="p-3.5">
                          <div class="flex items-center gap-1">
                            <span class="inline-block px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold text-foreground border border-border">
                              {{ r.sedeCodigo }}
                            </span>
                            @if (r.semestre) {
                              <span class="inline-block px-1.5 py-0.5 rounded bg-primary/10 text-[10px] font-bold text-primary">
                                Sem. {{ r.semestre }}
                              </span>
                            }
                          </div>
                          <span class="text-[11px] text-muted-foreground block mt-0.5">{{ r.carreraNombre || r.carreraCodigo }}</span>
                        </td>
                        }

                        <!-- Plan Curricular -->
                        @if (columnasRatificacion()['planCurricular']) {
                        <td class="p-3.5 text-center">
                          @if (r.planCurricular) {
                            <span class="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-bold">
                              {{ r.planCurricular }}
                            </span>
                          } @else {
                            <span class="text-muted-foreground text-[10px]">—</span>
                          }
                        </td>
                        }

                        <!-- Asignatura -->
                        @if (columnasRatificacion()['asignatura']) {
                        <td class="p-3.5">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono text-[10px] font-black">
                              {{ r.materiaCodigo }}
                            </span>
                            @if (r.grupoCodigo && r.grupoCodigo !== 'SIN_GRUPO') {
                              <span class="text-[10px] font-bold text-muted-foreground">G: {{ r.grupoCodigo }}</span>
                            }
                            @if (r.acefala) {
                              <span class="px-1.5 py-0.2 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[9px] font-black border border-rose-200">
                                ACÉFALA
                              </span>
                            }
                            @if (r.esAsignacionDirector && !r.esReasignacionMateria) {
                              <span class="px-1.5 py-0.2 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[9px] font-bold border border-purple-200"
                                    title="Materia o grupo asignado manualmente por el Director">
                                Asignación Dir.
                              </span>
                            }
                            @if (r.esReasignacionMateria) {
                              <span class="px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-black border border-indigo-200"
                                    [title]="r.reasignadaOrigenTexto || 'Reasignación de materia'">
                                <i class="pi pi-arrow-right-arrow-left text-[8px] mr-0.5"></i> {{ r.reasignadaOrigenTexto || 'Reasignada' }}
                              </span>
                            }
                            @if (puedeOperar()) {
                              <button
                                type="button"
                                (click)="toggleProyeccionMateria(r)"
                                [title]="r.materiaHabilitada === false ? 'Materia DESHABILITADA en proyección. Click para habilitar.' : 'Materia HABILITADA en proyección. Click para deshabilitar.'"
                                [class]="r.materiaHabilitada === false
                                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'"
                                class="px-1.5 py-0.2 rounded border text-[9px] font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-80 transition-opacity">
                                <i [class]="r.materiaHabilitada === false ? 'pi pi-eye-slash text-[8px]' : 'pi pi-check-circle text-[8px]'"></i>
                                <span>{{ r.materiaHabilitada === false ? 'Deshabilitada' : 'Habilitada' }}</span>
                              </button>
                            } @else if (r.materiaHabilitada === false) {
                              <span class="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 text-[9px] font-bold inline-flex items-center gap-1">
                                <i class="pi pi-eye-slash text-[8px]"></i> Deshabilitada
                              </span>
                            }
                          </div>
                          <div class="font-bold mt-0.5" [class]="r.materiaHabilitada === false ? 'text-muted-foreground line-through' : 'text-foreground'">
                            {{ r.materiaNombre }}
                          </div>
                          @if (r.reasignadaAotraMateria) {
                            <div class="mt-1 text-[10px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                              <i class="pi pi-directions text-[9px]"></i>
                              <span>Reasignada a: {{ r.reasignadaDestinoTexto }}</span>
                            </div>
                          } @else if (r.materiaHabilitada === false && !r.acefala && r.estadoDefinitivo !== 'DESHABILITADA' && r.validacionDirectorCarrera?.estado !== 'OBSERVADO') {
                            <button
                              type="button"
                              (click)="abrirModalObservacion(r, 'DIRECTOR_CARRERA', 'OBSERVADO')"
                              class="mt-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-[9px] font-black inline-flex items-center gap-1 cursor-pointer hover:bg-rose-500/25">
                              <i class="pi pi-exclamation-triangle text-[9px]"></i>
                              <span>Requiere Observación Obligatoria (Click para registrar)</span>
                            </button>
                          }
                        </td>
                        }

                        <!-- Tipo de Materia -->
                        @if (columnasRatificacion()['tipoMateria']) {
                        <td class="p-3.5 text-center">
                          @if (r.tipoMateria) {
                            <span class="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase border"
                                  [class]="r.tipoMateria === 'TEORICO'
                                    ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                                    : (r.tipoMateria === 'PRACTICO'
                                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                      : 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30')">
                              {{ etiquetaTipoMateria(r.tipoMateria) }}
                            </span>
                          } @else {
                            <span class="text-muted-foreground text-[10px]">—</span>
                          }
                        </td>
                        }

                        <!-- Nota Director -->
                        @if (columnasRatificacion()['notaDirector']) {
                        <td class="p-3.5 text-center font-mono font-bold text-foreground" [class.opacity-50]="r.reasignadaAotraMateria">
                          @if (r.esReasignacionMateria || (!r.acefala && !r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA')) {
                            {{ r.notaDirector50 !== null && r.notaDirector50 !== undefined ? (r.notaDirector50 | number:'1.1-1') : '—' }}
                          } @else {
                            <span class="text-muted-foreground text-xs">—</span>
                          }
                        </td>
                        }

                        <!-- Nota Estudiantes -->
                        @if (columnasRatificacion()['notaEstudiantes']) {
                        <td class="p-3.5 text-center font-mono font-bold text-foreground" [class.opacity-50]="r.reasignadaAotraMateria">
                          @if (r.esReasignacionMateria || (!r.acefala && !r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA')) {
                            {{ r.notaEstudiantes50 !== null && r.notaEstudiantes50 !== undefined ? (r.notaEstudiantes50 | number:'1.1-1') : '—' }}
                          } @else {
                            <span class="text-muted-foreground text-xs">—</span>
                          }
                        </td>
                        }

                        <!-- Nota Final -->
                        @if (columnasRatificacion()['notaFinal']) {
                        <td class="p-3.5 text-center" [class.opacity-50]="r.reasignadaAotraMateria">
                          @if (r.esReasignacionMateria || (!r.acefala && !r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA')) {
                            <span class="font-mono font-black text-sm px-2 py-0.5 rounded-lg border"
                                  [class]="r.notaFinal100 >= 71 ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200'">
                              {{ r.notaFinal100 !== null && r.notaFinal100 !== undefined ? (r.notaFinal100 | number:'1.1-1') : '0.0' }}
                            </span>
                          } @else {
                            <span class="text-muted-foreground text-xs">—</span>
                          }
                        </td>
                        }

                        <!-- Estado Ratificación -->
                        @if (columnasRatificacion()['estado']) {
                        <td class="p-3.5 text-center">
                          @if (r.estadoDefinitivo === 'DESHABILITADA') {
                            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 text-[10px] font-bold uppercase">
                              <i class="pi pi-eye-slash text-[9px]"></i> DESHABILITADA
                            </span>
                          } @else if (r.acefala) {
                            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 text-[10px] font-bold uppercase">
                              PENDIENTE ASIGNACIÓN
                            </span>
                          } @else if (r.reasignadaAotraMateria) {
                            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 text-[10px] font-black uppercase tracking-wider">
                              <i class="pi pi-directions text-[9px]"></i> REASIGNADA
                            </span>
                          } @else if (!r.esReasignacionMateria && (r.esAsignacionDirector || r.estadoDefinitivo === 'REASIGNADO' || r.estadoDefinitivo === 'ASIGNADO_DIRECTOR')) {
                            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 text-[10px] font-black uppercase tracking-wider">
                              <i class="pi pi-sync text-[9px]"></i> {{ r.estadoDefinitivo === 'REASIGNADO' ? 'REASIGNACIÓN DE GRUPO' : 'ASIGNACIÓN DIR.' }}
                            </span>
                          } @else {
                            <div class="inline-flex flex-col items-center gap-1">
                              @if ((r.estadoFinal || r.estadoDefinitivo) === 'RATIFICADO') {
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 text-[10px] font-black uppercase tracking-wider">
                                  <i class="pi pi-check text-[9px]"></i> RATIFICADO
                                </span>
                              } @else {
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700 text-[10px] font-black uppercase tracking-wider">
                                  <i class="pi pi-times text-[9px]"></i> NO RATIFICADO
                                </span>
                              }

                              @if (r.modificadoManualmente || r.esModificadoManualmente) {
                                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-100 dark:purple-950 text-purple-800 dark:text-purple-300 text-[9px] font-bold border border-purple-200"
                                      [title]="'Modificado por: ' + (r.modificadoPorNombre || r.modificadoPor || r.modificadoPorUsuario) + '\nMotivo: ' + (r.motivoModificacion || 'Sin detalle')">
                                  <i class="pi pi-pencil text-[8px]"></i> Modificado Manualmente
                                </span>
                              }
                            </div>
                          }
                        </td>
                        }

                        <!-- Observaciones Multinivel (Directores y Vicerrectorado) -->
                        @if (columnasRatificacion()['observaciones']) {
                        <td class="p-3.5 text-center">
                          <div class="inline-flex flex-col gap-1.5 w-full max-w-[190px] mx-auto text-[10px]">
                            <!-- Dir. Carrera -->
                            <button 
                              type="button" 
                              (click)="abrirModalObservacion(r, 'DIRECTOR_CARRERA')"
                              [disabled]="!puedeAbrirModalValidacion(r.validacionDirectorCarrera, 'DIRECTOR_CARRERA')"
                              [title]="(r.validacionDirectorCarrera?.usuarioNombre ? 'Por: ' + r.validacionDirectorCarrera?.usuarioNombre + '\n' : '') + (r.validacionDirectorCarrera?.observacion || (puedeEditarValidacion('DIRECTOR_CARRERA') ? 'Click para validar u observar como Director de Carrera' : 'Click para ver detalle de validación'))"
                              class="w-full px-2 py-1 rounded-lg border text-left flex flex-col gap-0.5 transition-colors cursor-pointer disabled:cursor-default"
                              [class]="r.validacionDirectorCarrera?.estado === 'OBSERVADO' ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 text-rose-700 dark:text-rose-300 font-black' : (r.validacionDirectorCarrera?.estado === 'VALIDADO' ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-700 dark:text-emerald-300 font-bold' : 'bg-muted/40 border-border text-muted-foreground hover:bg-muted')">
                              <div class="w-full flex items-center justify-between gap-1">
                                <span class="flex items-center gap-1 truncate">
                                  <i [class]="r.validacionDirectorCarrera?.estado === 'OBSERVADO' ? 'pi pi-exclamation-triangle text-rose-600' : (r.validacionDirectorCarrera?.estado === 'VALIDADO' ? 'pi pi-check text-emerald-600' : 'pi pi-circle text-[8px]')"></i>
                                  <span>Dir. Carrera</span>
                                </span>
                                <span class="flex items-center gap-1 shrink-0 font-mono text-[9px]">
                                  @if (r.validacionDirectorCarrera?.adjuntoPdfNombre) {
                                    <i class="pi pi-paperclip text-primary" title="Tiene respaldo PDF adjunto"></i>
                                  }
                                  <span>{{ r.validacionDirectorCarrera?.estado || 'PENDIENTE' }}</span>
                                </span>
                              </div>
                              @if (r.validacionDirectorCarrera?.estado === 'OBSERVADO' && r.validacionDirectorCarrera?.usuarioNombre) {
                                <span class="text-[8px] font-normal opacity-80 truncate w-full pl-3.5">
                                  Por: {{ r.validacionDirectorCarrera?.usuarioNombre }}
                                </span>
                              }
                            </button>

                            <!-- Dir. Académico -->
                            <button 
                              type="button" 
                              (click)="abrirModalObservacion(r, 'DIRECTOR_ACADEMICO')"
                              [disabled]="!puedeAbrirModalValidacion(r.validacionDirectorAcademico, 'DIRECTOR_ACADEMICO')"
                              [title]="(r.validacionDirectorAcademico?.usuarioNombre ? 'Por: ' + r.validacionDirectorAcademico?.usuarioNombre + '\n' : '') + (r.validacionDirectorAcademico?.observacion || (puedeEditarValidacion('DIRECTOR_ACADEMICO') ? 'Click para validar u observar como Dirección Académica' : 'Click para ver detalle de validación'))"
                              class="w-full px-2 py-1 rounded-lg border text-left flex flex-col gap-0.5 transition-colors cursor-pointer disabled:cursor-default"
                              [class]="r.validacionDirectorAcademico?.estado === 'OBSERVADO' ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 text-rose-700 dark:text-rose-300 font-black' : (r.validacionDirectorAcademico?.estado === 'VALIDADO' ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-700 dark:text-emerald-300 font-bold' : 'bg-muted/40 border-border text-muted-foreground hover:bg-muted')">
                              <div class="w-full flex items-center justify-between gap-1">
                                <span class="flex items-center gap-1 truncate">
                                  <i [class]="r.validacionDirectorAcademico?.estado === 'OBSERVADO' ? 'pi pi-exclamation-triangle text-rose-600' : (r.validacionDirectorAcademico?.estado === 'VALIDADO' ? 'pi pi-check text-emerald-600' : 'pi pi-circle text-[8px]')"></i>
                                  <span>Dir. Académico</span>
                                </span>
                                <span class="flex items-center gap-1 shrink-0 font-mono text-[9px]">
                                  @if (r.validacionDirectorAcademico?.adjuntoPdfNombre) {
                                    <i class="pi pi-paperclip text-primary" title="Tiene respaldo PDF adjunto"></i>
                                  }
                                  <span>{{ r.validacionDirectorAcademico?.estado || 'PENDIENTE' }}</span>
                                </span>
                              </div>
                              @if (r.validacionDirectorAcademico?.estado === 'OBSERVADO' && r.validacionDirectorAcademico?.usuarioNombre) {
                                <span class="text-[8px] font-normal opacity-80 truncate w-full pl-3.5">
                                  Por: {{ r.validacionDirectorAcademico?.usuarioNombre }}
                                </span>
                              }
                            </button>

                            <!-- Vicerrectorado -->
                            <button 
                              type="button" 
                              (click)="abrirModalObservacion(r, 'VICERRECTOR_INSTITUCIONAL')"
                              [disabled]="!puedeAbrirModalValidacion(r.validacionVicerrectorado, 'VICERRECTOR_INSTITUCIONAL')"
                              [title]="(r.validacionVicerrectorado?.usuarioNombre ? 'Por: ' + r.validacionVicerrectorado?.usuarioNombre + '\n' : '') + (r.validacionVicerrectorado?.observacion || (puedeEditarValidacion('VICERRECTOR_INSTITUCIONAL') ? 'Click para validar u observar como Vicerrectorado' : 'Click para ver detalle de validación'))"
                              class="w-full px-2 py-1 rounded-lg border text-left flex flex-col gap-0.5 transition-colors cursor-pointer disabled:cursor-default"
                              [class]="r.validacionVicerrectorado?.estado === 'OBSERVADO' ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 text-rose-700 dark:text-rose-300 font-black' : (r.validacionVicerrectorado?.estado === 'VALIDADO' ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-700 dark:text-emerald-300 font-bold' : 'bg-muted/40 border-border text-muted-foreground hover:bg-muted')">
                              <div class="w-full flex items-center justify-between gap-1">
                                <span class="flex items-center gap-1 truncate">
                                  <i [class]="r.validacionVicerrectorado?.estado === 'OBSERVADO' ? 'pi pi-exclamation-triangle text-rose-600' : (r.validacionVicerrectorado?.estado === 'VALIDADO' ? 'pi pi-check text-emerald-600' : 'pi pi-circle text-[8px]')"></i>
                                  <span>Vicerrectorado</span>
                                </span>
                                <span class="flex items-center gap-1 shrink-0 font-mono text-[9px]">
                                  @if (r.validacionVicerrectorado?.adjuntoPdfNombre) {
                                    <i class="pi pi-paperclip text-primary" title="Tiene respaldo PDF adjunto"></i>
                                  }
                                  <span>{{ r.validacionVicerrectorado?.estado || 'PENDIENTE' }}</span>
                                </span>
                              </div>
                              @if (r.validacionVicerrectorado?.estado === 'OBSERVADO' && r.validacionVicerrectorado?.usuarioNombre) {
                                <span class="text-[8px] font-normal opacity-80 truncate w-full pl-3.5">
                                  Por: {{ r.validacionVicerrectorado?.usuarioNombre }}
                                </span>
                              }
                            </button>
                          </div>
                        </td>
                        }

                        <!-- Acciones -->
                        @if (columnasRatificacion()['acciones']) {
                        <td class="p-3.5 text-right">
                          <div class="inline-flex items-center justify-end gap-1.5">
                            @if (r.acefala || r.estadoDefinitivo === 'DESHABILITADA') {
                              @if (r.acefala) {
                                <button 
                                  type="button" 
                                  (click)="abrirModalAsignarAcefalia(r)"
                                  aria-label="Asignar Docente a Materia Acéfala"
                                  class="relative group/btn w-8 h-8 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground inline-flex items-center justify-center shadow-xs transition-all hover:scale-105 cursor-pointer">
                                  <i class="pi pi-user-plus text-xs"></i>
                                  <span class="pointer-events-none opacity-0 group-hover/btn:opacity-100 translate-y-1 group-hover/btn:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[10px] font-bold whitespace-nowrap shadow-lg z-30">
                                    Asignar Docente
                                  </span>
                                </button>
                              }
                            } @else {
                              @if (!r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR') {
                                <button 
                                  type="button" 
                                  (click)="abrirFichaOficialDesdeRatificacion(r)"
                                  aria-label="Ver Ficha Oficial"
                                  class="relative group/btn w-8 h-8 rounded-xl border border-primary/30 hover:border-primary bg-primary/10 hover:bg-primary/20 text-primary inline-flex items-center justify-center transition-all hover:scale-105 cursor-pointer">
                                  <i class="pi pi-file-check text-xs"></i>
                                  <span class="pointer-events-none opacity-0 group-hover/btn:opacity-100 translate-y-1 group-hover/btn:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[10px] font-bold whitespace-nowrap shadow-lg z-30">
                                    Ver Ficha Oficial
                                  </span>
                                </button>
                              }
                              @if (puedeOperar() && !r.reasignadaAotraMateria && !r.esReasignacionMateria) {
                                <button 
                                  type="button" 
                                  (click)="abrirModalReasignarDocente(r)"
                                  aria-label="Reasignar Materia al Docente"
                                  class="relative group/btn w-8 h-8 rounded-xl border border-amber-500/30 hover:border-amber-500 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 inline-flex items-center justify-center transition-all hover:scale-105 cursor-pointer">
                                  <i class="pi pi-arrow-right-arrow-left text-xs"></i>
                                  <span class="pointer-events-none opacity-0 group-hover/btn:opacity-100 translate-y-1 group-hover/btn:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[10px] font-bold whitespace-nowrap shadow-lg z-30">
                                    Reasignar Materia al Docente
                                  </span>
                                </button>
                              }
                            }
                            @if (puedeOperar()) {
                              <button 
                                type="button" 
                                (click)="abrirModalCrearGrupo(r)"
                                aria-label="Agregar Nuevo Grupo"
                                class="relative group/btn w-8 h-8 rounded-xl border border-border hover:border-primary/50 bg-card hover:bg-muted text-primary inline-flex items-center justify-center transition-all hover:scale-105 cursor-pointer">
                                <i class="pi pi-plus-circle text-xs"></i>
                                <span class="pointer-events-none opacity-0 group-hover/btn:opacity-100 translate-y-1 group-hover/btn:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[10px] font-bold whitespace-nowrap shadow-lg z-30">
                                  Agregar Nuevo Grupo
                                </span>
                              </button>
                            }
                            @if (r.esAsignacionDirector && puedeOperar()) {
                              <button 
                                type="button" 
                                (click)="confirmarEliminarAsignacionDirector(r)"
                                [attr.aria-label]="r.estadoDefinitivo === 'REASIGNADO' ? 'Revertir Reasignación' : 'Quitar Grupo'"
                                class="relative group/btn w-8 h-8 rounded-xl border border-rose-500/30 hover:border-rose-500 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 inline-flex items-center justify-center transition-all hover:scale-105 cursor-pointer">
                                <i class="pi pi-trash text-xs"></i>
                                <span class="pointer-events-none opacity-0 group-hover/btn:opacity-100 translate-y-1 group-hover/btn:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[10px] font-bold whitespace-nowrap shadow-lg z-30">
                                  {{ r.estadoDefinitivo === 'REASIGNADO' ? 'Revertir Reasignación' : 'Quitar Grupo' }}
                                </span>
                              </button>
                            }
                            @if (puedeModificarRatificacion()) {
                              <button 
                                type="button" 
                                (click)="abrirModalModificarRatificacion(r)"
                                aria-label="Cambiar Estado de Ratificación"
                                class="relative group/btn w-8 h-8 rounded-xl border border-purple-500/30 hover:border-purple-500 bg-purple-500/10 hover:bg-purple-500/20 text-purple-700 dark:text-purple-400 inline-flex items-center justify-center transition-all hover:scale-105 cursor-pointer">
                                <i class="pi pi-sync text-xs"></i>
                                <span class="pointer-events-none opacity-0 group-hover/btn:opacity-100 translate-y-1 group-hover/btn:translate-y-0 transition-all duration-150 absolute bottom-full right-0 mb-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[10px] font-bold whitespace-nowrap shadow-lg z-30">
                                  Cambiar Ratificación
                                </span>
                              </button>
                            }
                          </div>
                        </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              } @else {
                <!-- VISTA PLAN CURRICULAR EN TABLA AGRUPADA POR SEMESTRE -->
                <div class="p-4 space-y-5 bg-muted/10">
                  @for (grupo of ratificacionesPorSemestre(); track grupo.semestre) {
                    <div class="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                      <!-- Cabecera del Semestre -->
                      <div class="px-4 py-2.5 bg-muted/50 border-b border-border flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                          <span class="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-black tracking-wide">
                            {{ grupo.label }}
                          </span>
                          <span class="text-xs font-bold text-muted-foreground">
                            {{ grupo.items.length }} {{ grupo.items.length === 1 ? 'asignatura / grupo' : 'asignaturas / grupos' }}
                          </span>
                        </div>
                        <div class="flex items-center gap-2">
                          @if (grupo.acefalasCount > 0) {
                            <span class="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-300 text-[10px] font-black">
                              {{ grupo.acefalasCount }} {{ grupo.acefalasCount === 1 ? 'Acéfala' : 'Acéfalas' }}
                            </span>
                          }
                        </div>
                      </div>

                      <!-- Tabla de Materias del Semestre -->
                      <div class="overflow-x-auto">
                        <table class="w-full text-left border-collapse text-xs">
                          <thead class="bg-muted/30 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                            <tr>
                              @if (columnasRatificacion()['asignatura']) {
                                <th class="p-3">Asignatura</th>
                              }
                              @if (columnasRatificacion()['planCurricular']) {
                                <th class="p-3 text-center">Plan</th>
                              }
                              @if (columnasRatificacion()['tipoMateria']) {
                                <th class="p-3 text-center">Tipo</th>
                              }
                              @if (columnasRatificacion()['docente']) {
                                <th class="p-3">Docente</th>
                              }
                              @if (columnasRatificacion()['sedeCarrera']) {
                                <th class="p-3">Sede / Carrera</th>
                              }
                              @if (columnasRatificacion()['notaDirector']) {
                                <th class="p-3 text-center">Nota Dir.</th>
                              }
                              @if (columnasRatificacion()['notaEstudiantes']) {
                                <th class="p-3 text-center">Nota Est.</th>
                              }
                              @if (columnasRatificacion()['notaFinal']) {
                                <th class="p-3 text-center">Nota Final</th>
                              }
                              @if (columnasRatificacion()['estado']) {
                                <th class="p-3 text-center">Estado</th>
                              }
                              @if (columnasRatificacion()['observaciones']) {
                                <th class="p-3 text-center">Observaciones</th>
                              }
                              @if (columnasRatificacion()['acciones']) {
                                <th class="p-3 text-right">Acciones</th>
                              }
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-border">
                            @for (r of grupo.items; track r.id) {
                              <tr [class]="r.acefala ? 'bg-rose-500/5 hover:bg-muted/20 transition-colors' : 'hover:bg-muted/20 transition-colors'">
                                @if (columnasRatificacion()['asignatura']) {
                                  <td class="p-3">
                                    <div class="flex flex-wrap items-center gap-1.5">
                                      <span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono text-[10px] font-black">
                                        {{ r.materiaCodigo }}
                                      </span>
                                      @if (r.grupoCodigo && r.grupoCodigo !== 'SIN_GRUPO') {
                                        <span class="text-[10px] font-bold text-muted-foreground">G: {{ r.grupoCodigo }}</span>
                                      }
                                      @if (puedeOperar() && !r.reasignadaAotraMateria) {
                                        <button
                                          type="button"
                                          (click)="toggleProyeccionMateria(r)"
                                          [class]="r.materiaHabilitada === false
                                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300'
                                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'"
                                          class="px-1.5 py-0.2 rounded border text-[9px] font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-80">
                                          <i [class]="r.materiaHabilitada === false ? 'pi pi-eye-slash text-[8px]' : 'pi pi-check-circle text-[8px]'"></i>
                                          <span>{{ r.materiaHabilitada === false ? 'Deshabilitada' : 'Habilitada' }}</span>
                                        </button>
                                      }
                                    </div>
                                    <div class="font-bold mt-0.5" [class]="r.materiaHabilitada === false || r.reasignadaAotraMateria ? 'text-muted-foreground line-through' : 'text-foreground'">
                                      {{ r.materiaNombre }}
                                    </div>
                                  </td>
                                }
                                @if (columnasRatificacion()['planCurricular']) {
                                  <td class="p-3 text-center">
                                    @if (r.planCurricular) {
                                      <span class="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-bold">
                                        {{ r.planCurricular }}
                                      </span>
                                    } @else {
                                      <span class="text-muted-foreground text-[10px]">—</span>
                                    }
                                  </td>
                                }
                                @if (columnasRatificacion()['tipoMateria']) {
                                  <td class="p-3 text-center">
                                    @if (r.tipoMateria) {
                                      <span class="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase border"
                                            [class]="r.tipoMateria === 'TEORICO'
                                              ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                                              : (r.tipoMateria === 'PRACTICO'
                                                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                                : 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30')">
                                        {{ etiquetaTipoMateria(r.tipoMateria) }}
                                      </span>
                                    } @else {
                                      <span class="text-muted-foreground text-[10px]">—</span>
                                    }
                                  </td>
                                }
                                @if (columnasRatificacion()['docente']) {
                                  <td class="p-3 font-bold text-foreground">
                                    @if (r.acefala) {
                                      <span class="text-rose-600 dark:text-rose-400 font-extrabold text-[11px] flex items-center gap-1">
                                        <i class="pi pi-exclamation-circle text-xs"></i> SIN DOCENTE
                                      </span>
                                    } @else {
                                      <div>{{ r.docenteNombre }}</div>
                                      @if (r.docenteCi) {
                                        <div class="text-[10px] font-mono text-muted-foreground font-normal">CI: {{ r.docenteCi }}</div>
                                      }
                                    }
                                  </td>
                                }
                                @if (columnasRatificacion()['sedeCarrera']) {
                                  <td class="p-3">
                                    <span class="inline-block px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold text-foreground border border-border">{{ r.sedeCodigo }}</span>
                                    <span class="text-[10px] text-muted-foreground block mt-0.5">{{ r.carreraNombre || r.carreraCodigo }}</span>
                                  </td>
                                }
                                @if (columnasRatificacion()['notaDirector']) {
                                  <td class="p-3 text-center font-mono font-bold">
                                    @if (r.esReasignacionMateria || (!r.acefala && !r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA')) {
                                      {{ r.notaDirector50 !== null && r.notaDirector50 !== undefined ? (r.notaDirector50 | number:'1.1-1') : '—' }}
                                    } @else { <span class="text-muted-foreground">—</span> }
                                  </td>
                                }
                                @if (columnasRatificacion()['notaEstudiantes']) {
                                  <td class="p-3 text-center font-mono font-bold">
                                    @if (r.esReasignacionMateria || (!r.acefala && !r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA')) {
                                      {{ r.notaEstudiantes50 !== null && r.notaEstudiantes50 !== undefined ? (r.notaEstudiantes50 | number:'1.1-1') : '—' }}
                                    } @else { <span class="text-muted-foreground">—</span> }
                                  </td>
                                }
                                @if (columnasRatificacion()['notaFinal']) {
                                  <td class="p-3 text-center">
                                    @if (r.esReasignacionMateria || (!r.acefala && !r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA')) {
                                      <span class="font-mono font-black text-xs px-2 py-0.5 rounded border"
                                            [class]="r.notaFinal100 >= 71 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'">
                                        {{ r.notaFinal100 !== null && r.notaFinal100 !== undefined ? (r.notaFinal100 | number:'1.1-1') : '0.0' }}
                                      </span>
                                    } @else { <span class="text-muted-foreground">—</span> }
                                  </td>
                                }
                                @if (columnasRatificacion()['estado']) {
                                  <td class="p-3 text-center">
                                    @if (r.estadoDefinitivo === 'DESHABILITADA') {
                                      <span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[9px] font-black">DESHABILITADA</span>
                                    } @else if (r.acefala) {
                                      <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black">PENDIENTE</span>
                                    } @else if (r.reasignadaAotraMateria) {
                                      <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black">REASIGNADA</span>
                                    } @else if (!r.esReasignacionMateria && (r.esAsignacionDirector || r.estadoDefinitivo === 'REASIGNADO' || r.estadoDefinitivo === 'ASIGNADO_DIRECTOR')) {
                                      <span class="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[9px] font-black">ASIGNACIÓN DIR.</span>
                                    } @else {
                                      <span class="px-2 py-0.5 rounded-full text-[9px] font-black uppercase"
                                            [class]="(r.estadoFinal || r.estadoDefinitivo) === 'RATIFICADO' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'">
                                        {{ (r.estadoFinal || r.estadoDefinitivo) === 'RATIFICADO' ? 'RATIFICADO' : 'NO RATIFICADO' }}
                                      </span>
                                    }
                                  </td>
                                }
                                @if (columnasRatificacion()['observaciones']) {
                                  <td class="p-3 text-center">
                                    <div class="inline-flex items-center gap-1 flex-wrap justify-center">
                                      <button type="button" (click)="abrirModalObservacion(r, 'DIRECTOR_CARRERA')" [disabled]="!puedeAbrirModalValidacion(r.validacionDirectorCarrera, 'DIRECTOR_CARRERA')"
                                              [class]="r.validacionDirectorCarrera?.estado === 'OBSERVADO' ? 'bg-rose-50 border-rose-300 text-rose-700' : (r.validacionDirectorCarrera?.estado === 'VALIDADO' ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-muted/50 border-border text-muted-foreground')"
                                              class="px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer disabled:cursor-default">
                                        DC: {{ r.validacionDirectorCarrera?.estado || 'PEND.' }}
                                      </button>
                                      <button type="button" (click)="abrirModalObservacion(r, 'DIRECTOR_ACADEMICO')" [disabled]="!puedeAbrirModalValidacion(r.validacionDirectorAcademico, 'DIRECTOR_ACADEMICO')"
                                              [class]="r.validacionDirectorAcademico?.estado === 'OBSERVADO' ? 'bg-rose-50 border-rose-300 text-rose-700' : (r.validacionDirectorAcademico?.estado === 'VALIDADO' ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-muted/50 border-border text-muted-foreground')"
                                              class="px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer disabled:cursor-default">
                                        DA: {{ r.validacionDirectorAcademico?.estado || 'PEND.' }}
                                      </button>
                                      <button type="button" (click)="abrirModalObservacion(r, 'VICERRECTOR_INSTITUCIONAL')" [disabled]="!puedeAbrirModalValidacion(r.validacionVicerrectorado, 'VICERRECTOR_INSTITUCIONAL')"
                                              [class]="r.validacionVicerrectorado?.estado === 'OBSERVADO' ? 'bg-rose-50 border-rose-300 text-rose-700' : (r.validacionVicerrectorado?.estado === 'VALIDADO' ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-muted/50 border-border text-muted-foreground')"
                                              class="px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer disabled:cursor-default">
                                        VR: {{ r.validacionVicerrectorado?.estado || 'PEND.' }}
                                      </button>
                                    </div>
                                  </td>
                                }
                                @if (columnasRatificacion()['acciones']) {
                                  <td class="p-3 text-right">
                                    <div class="inline-flex items-center gap-1 justify-end">
                                      @if (r.acefala) {
                                        <button type="button" (click)="abrirModalAsignarAcefalia(r)" title="Asignar Docente"
                                                class="w-7 h-7 rounded-lg bg-primary text-primary-foreground inline-flex items-center justify-center cursor-pointer hover:opacity-90">
                                          <i class="pi pi-user-plus text-[11px]"></i>
                                        </button>
                                      } @else if (!r.esAsignacionDirector && r.estadoDefinitivo !== 'REASIGNADO' && r.estadoDefinitivo !== 'ASIGNADO_DIRECTOR' && r.estadoDefinitivo !== 'DESHABILITADA') {
                                        <button type="button" (click)="abrirFichaOficialDesdeRatificacion(r)" title="Ver Ficha Oficial"
                                                class="w-7 h-7 rounded-lg border border-primary/30 bg-primary/10 text-primary inline-flex items-center justify-center cursor-pointer hover:bg-primary/20">
                                          <i class="pi pi-file-check text-[11px]"></i>
                                        </button>
                                      }
                                      @if (puedeOperar() && !r.acefala && !r.reasignadaAotraMateria && !r.esReasignacionMateria && r.estadoDefinitivo !== 'DESHABILITADA') {
                                        <button type="button" (click)="abrirModalReasignarDocente(r)" title="Reasignar Materia al Docente"
                                                class="w-7 h-7 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 inline-flex items-center justify-center cursor-pointer hover:bg-amber-500/20">
                                          <i class="pi pi-arrow-right-arrow-left text-[11px]"></i>
                                        </button>
                                      }
                                      @if (puedeOperar()) {
                                        <button type="button" (click)="abrirModalCrearGrupo(r)" title="Agregar Nuevo Grupo"
                                                class="w-7 h-7 rounded-lg border border-border bg-card text-primary inline-flex items-center justify-center cursor-pointer hover:bg-muted">
                                          <i class="pi pi-plus-circle text-[11px]"></i>
                                        </button>
                                      }
                                      @if (r.esAsignacionDirector && puedeOperar()) {
                                        <button type="button" (click)="confirmarEliminarAsignacionDirector(r)" [title]="r.estadoDefinitivo === 'REASIGNADO' ? 'Revertir Reasignación' : 'Quitar Grupo'"
                                                class="w-7 h-7 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 inline-flex items-center justify-center cursor-pointer hover:bg-rose-500/20">
                                          <i class="pi pi-trash text-[11px]"></i>
                                        </button>
                                      }
                                    </div>
                                  </td>
                                }
                              </tr>
                            }
                          </tbody>
                        </table>
                      </div>
                    </div>
                  }
                </div>
              }
            }
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- VISTA 4: REPORTE DE CUMPLIMIENTO INSTITUCIONAL                      -->
      <!-- =================================================================== -->
      @if (vistaActiva() === 'cumplimiento') {
        <div class="space-y-5">
          <!-- Filtros de Cumplimiento -->
          <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 class="text-base font-black text-foreground flex items-center gap-2">
                  <i class="pi pi-chart-bar text-primary"></i>
                  <span>Reporte de Cumplimiento de Evaluación Docente</span>
                </h3>
                <p class="text-xs text-muted-foreground mt-0.5">
                  Porcentajes de avance y cobertura evaluativa por Sede, Carrera y Materia (Directores de Carrera y Estudiantes).
                </p>
              </div>
              <div class="flex items-center gap-2">
                <button 
                  type="button" 
                  (click)="descargarReporteCumplimientoExcel()"
                  [disabled]="cumplimientosFiltrados().length === 0"
                  class="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-xs py-2 px-3 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50">
                  <i class="pi pi-file-excel text-emerald-600"></i>
                  <span>Exportar Excel</span>
                </button>
                <button 
                  type="button" 
                  (click)="descargarReporteCumplimientoPdf()"
                  [disabled]="cumplimientosFiltrados().length === 0"
                  class="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold text-xs py-2 px-3 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50">
                  <i class="pi pi-file-pdf text-rose-600"></i>
                  <span>Descargar PDF</span>
                </button>
                <button 
                  type="button" 
                  (click)="cargarCumplimiento()"
                  [disabled]="cargandoCumplimientos()"
                  class="bg-card border border-border hover:bg-muted text-foreground font-bold text-xs py-2 px-3 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer">
                  <i [class]="cargandoCumplimientos() ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'" class="text-xs"></i>
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            <!-- Controles de Filtro -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Gestión
                </label>
                <select 
                  [ngModel]="storage.gestionActiva()" 
                  (ngModelChange)="onGestionChange($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-black text-foreground outline-none focus:border-primary">
                  <option value="II-2026">II-2026 (Activa)</option>
                  <option value="I-2026">I-2026</option>
                  <option value="II-2025">II-2025</option>
                </select>
              </div>

              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Sede
                </label>
                <select 
                  [ngModel]="filtroSedeCodigo" 
                  (ngModelChange)="onSedeChange($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="">Todas las Sedes</option>
                  @for (sede of sedes(); track sede.branchOfficeId) {
                    <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
                  }
                </select>
              </div>

              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Carrera
                </label>
                <select 
                  [ngModel]="filtroCarreraCodigo" 
                  (ngModelChange)="onCarreraChange($event)"
                  class="w-full bg-muted/70 border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                  <option value="">Todas las Carreras</option>
                  @for (carrera of carreras(); track carrera.careerId) {
                    <option [value]="carrera.careerCode">{{ carrera.careerName }}</option>
                  }
                </select>
              </div>

              <div>
                <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                  Búsqueda
                </label>
                <div class="relative">
                  <i class="pi pi-search absolute left-3 top-2.5 text-muted-foreground text-xs"></i>
                  <input 
                    type="text" 
                    [ngModel]="busquedaCumplimiento()" 
                    (ngModelChange)="busquedaCumplimiento.set($event)"
                    placeholder="Materia, Carrera, Sede..." 
                    class="w-full bg-muted/70 border border-border rounded-xl pl-8 pr-3 py-2 text-xs text-foreground outline-none focus:border-primary" />
                </div>
              </div>
            </div>

            <!-- KPIs de Cumplimiento -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div class="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 block">Cumplimiento Directores</span>
                <span class="text-xl font-black text-indigo-600">{{ kpisCumplimiento().pctDirector }}%</span>
                <span class="text-[10px] text-muted-foreground block mt-0.5">{{ kpisCumplimiento().materiasEvaluadas }} / {{ kpisCumplimiento().totalMaterias }} materias</span>
              </div>
              <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">Participación Estudiantes</span>
                <span class="text-xl font-black text-emerald-600">{{ kpisCumplimiento().pctEstudiantes }}%</span>
                <span class="text-[10px] text-muted-foreground block mt-0.5">{{ kpisCumplimiento().estudiantesEvaluaron }} / {{ kpisCumplimiento().totalEstudiantes }} estudiantes</span>
              </div>
              <div class="bg-muted/30 border border-border rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">Total Materias</span>
                <span class="text-xl font-black text-foreground">{{ kpisCumplimiento().totalMaterias }}</span>
              </div>
              <div class="bg-muted/30 border border-border rounded-xl p-3 text-center">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">Total Estudiantes</span>
                <span class="text-xl font-black text-foreground">{{ kpisCumplimiento().totalEstudiantes }}</span>
              </div>
            </div>
          </div>

          <!-- Tabla de Desglose de Cumplimiento -->
          <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            @if (cargandoCumplimientos()) {
              <div class="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <i class="pi pi-spin pi-spinner text-primary text-base"></i>
                <span>Cargando datos de cumplimiento institucional...</span>
              </div>
            } @else if (cumplimientosFiltrados().length === 0) {
              <div class="py-12 text-center text-xs text-muted-foreground">
                <i class="pi pi-inbox text-3xl text-muted-foreground/50 block mb-2"></i>
                No se encontraron registros de cumplimiento para los filtros seleccionados.
              </div>
            } @else {
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse text-xs">
                  <thead class="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th class="p-3.5">Sede</th>
                      <th class="p-3.5">Carrera</th>
                      <th class="p-3.5">Asignatura</th>
                      <th class="p-3.5">Avance Director</th>
                      <th class="p-3.5">Avance Estudiantes</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    @for (c of cumplimientosFiltrados(); track (c.sedeCodigo + c.carreraCodigo + (c.materiaCodigo || ''))) {
                      <tr class="hover:bg-muted/20 transition-colors">
                        <td class="p-3.5">
                          <span class="px-2 py-0.5 rounded bg-muted text-[10px] font-mono font-bold text-foreground border border-border">
                            {{ c.sedeCodigo }}
                          </span>
                        </td>
                        <td class="p-3.5 font-bold text-foreground">
                          {{ c.carreraNombre || c.carreraCodigo }}
                        </td>
                        <td class="p-3.5">
                          @if (c.materiaCodigo) {
                            <div class="flex items-center gap-1.5">
                              <span class="font-mono text-[10px] font-black text-primary px-1.5 py-0.5 rounded bg-primary/10">
                                {{ c.materiaCodigo }}
                              </span>
                              @if (c.grupoCodigo) {
                                <span class="text-[10px] text-muted-foreground font-bold">G: {{ c.grupoCodigo }}</span>
                              }
                            </div>
                            <div class="text-foreground font-medium mt-0.5">{{ c.materiaNombre }}</div>
                          } @else {
                            <span class="text-muted-foreground italic">Todas las materias</span>
                          }
                        </td>
                        <td class="p-3.5">
                          <div class="flex items-center justify-between text-[11px] mb-1">
                            <span class="font-bold text-foreground">{{ c.porcentajeCumplimientoDirector }}%</span>
                            <span class="text-muted-foreground text-[10px]">{{ c.materiasEvaluadasDirector }} / {{ c.totalMateriasAsignadas }}</span>
                          </div>
                          <div class="w-36 h-2 bg-muted rounded-full overflow-hidden">
                            <div class="h-full rounded-full transition-all"
                                 [class]="c.porcentajeCumplimientoDirector === 100 ? 'bg-emerald-500' : c.porcentajeCumplimientoDirector > 0 ? 'bg-indigo-500' : 'bg-transparent'"
                                 [style.width.%]="c.porcentajeCumplimientoDirector"></div>
                          </div>
                        </td>
                        <td class="p-3.5">
                          <div class="flex items-center justify-between text-[11px] mb-1">
                            <span class="font-bold text-foreground">{{ c.porcentajeCumplimientoEstudiantes }}%</span>
                            <span class="text-muted-foreground text-[10px]">{{ c.totalEstudiantesEvaluaron }} / {{ c.totalEstudiantesMatriculados }}</span>
                          </div>
                          <div class="w-36 h-2 bg-muted rounded-full overflow-hidden">
                            <div class="h-full rounded-full transition-all"
                                 [class]="c.porcentajeCumplimientoEstudiantes >= 70 ? 'bg-emerald-500' : c.porcentajeCumplimientoEstudiantes > 0 ? 'bg-amber-500' : 'bg-transparent'"
                                 [style.width.%]="c.porcentajeCumplimientoEstudiantes"></div>
                          </div>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        </div>
      }

      <!-- ============================================================ -->
      <!-- VISTA FIRMANTES Y AUTORIDADES OFICIALES                      -->
      <!-- ============================================================ -->
      @if (vistaActiva() === 'firmantes' && esAdminOResponsable()) {
        <div class="space-y-6 animate-fade-in">
          <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 gap-2">
              <div class="flex items-center gap-2">
                <div class="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center text-sm font-bold">
                  <i class="pi pi-id-card"></i>
                </div>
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
                No se encontraron usuarios configurados para firmas.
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
                              {{ obtenerIniciales(f.nombreCompleto) }}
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
                          <select 
                            [ngModel]="f.tituloFirma" 
                            (ngModelChange)="onCambiarTituloFirma(f, $event)"
                            class="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-border bg-card focus:outline-hidden focus:ring-1 focus:ring-purple-600 shadow-2xs cursor-pointer">
                            <option value="Dirección Académica">Dirección Académica</option>
                            <option value="Vicerrectorado Institucional">Vicerrectorado Institucional</option>
                            <option value="Talento Humano">Talento Humano</option>
                          </select>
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
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL INTERACTIVO: APLICAR EVALUACIÓN DOCENTE                        -->
      <!-- =================================================================== -->
      @if (evaluandoMateria(); as mat) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            
            <!-- Modal Header -->
            <div class="p-5 border-b border-border bg-muted/40 flex items-start justify-between gap-4">
              <div>
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-primary/10 text-primary font-black text-[10px] tracking-wide uppercase">
                    Formulario de Evaluación
                  </span>
                  <h3 class="text-lg font-black text-foreground">
                    {{ instrumentoVigente()?.titulo || 'Evaluación de la Competencia Docente' }}
                  </h3>
                </div>
                
                <!-- Datos Generales Precargados -->
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
                  <div>
                    <span class="text-[10px] font-bold text-muted-foreground uppercase block">Docente</span>
                    <strong class="text-foreground">{{ evaluandoDocente()?.docenteNombre }}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] font-bold text-muted-foreground uppercase block">Asignatura</span>
                    <strong class="text-foreground">{{ mat.materiaNombre }} ({{ mat.materiaCodigo }})</strong>
                  </div>
                  <div>
                    <span class="text-[10px] font-bold text-muted-foreground uppercase block">Carrera</span>
                    <strong class="text-foreground">{{ filtroCarreraNombre() }}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] font-bold text-muted-foreground uppercase block">Evaluador</span>
                    <strong class="text-foreground">{{ auth.usuario()?.nombreCompleto || 'Director de Carrera' }}</strong>
                  </div>
                </div>
              </div>

              <button 
                type="button" 
                (click)="cerrarModalEvaluacion()"
                class="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center transition-colors">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <!-- Modal Body (Formulario Dinámico de Preguntas) -->
            <div class="p-6 overflow-y-auto space-y-6 flex-1">
              
              <!-- Campos de Fecha y Hora de Aplicación -->
              <div class="bg-primary/5 border border-primary/20 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                    <i class="pi pi-calendar text-primary mr-1"></i> Fecha de Aplicación *
                  </label>
                  <input 
                    type="date" 
                    [(ngModel)]="formFechaAplicacion" 
                    class="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary" />
                </div>
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                    <i class="pi pi-clock text-primary mr-1"></i> Hora de Aplicación
                  </label>
                  <input 
                    type="time" 
                    [(ngModel)]="formHoraAplicacion" 
                    class="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary" />
                </div>
              </div>

              <!-- Escala Referencial -->
              <div class="flex flex-wrap items-center justify-between gap-2 p-3 bg-muted/60 rounded-xl border border-border text-[11px]">
                <span class="font-extrabold uppercase text-muted-foreground">Niveles de Logro:</span>
                <div class="flex flex-wrap gap-2">
                  <span class="px-2 py-0.5 rounded bg-card border border-border font-bold">1 = Deficiente</span>
                  <span class="px-2 py-0.5 rounded bg-card border border-border font-bold">2 = Regular</span>
                  <span class="px-2 py-0.5 rounded bg-card border border-border font-bold">3 = Bueno</span>
                  <span class="px-2 py-0.5 rounded bg-card border border-border font-bold">4 = Muy Bueno</span>
                  <span class="px-2 py-0.5 rounded bg-card border border-border font-bold text-emerald-700">5 = Excelente</span>
                </div>
              </div>

              <!-- Bloques por Sección / Competencia -->
              @for (seccion of instrumentoVigente()?.secciones; track seccion.id) {
                <div class="border border-border rounded-xl overflow-hidden shadow-2xs">
                  <div class="bg-muted/70 px-4 py-3 flex items-center justify-between border-b border-border">
                    <div class="flex items-center gap-2">
                      <span class="h-6 w-6 rounded-md bg-primary text-primary-foreground font-black text-xs flex items-center justify-center">
                        {{ seccion.orden }}
                      </span>
                      <h4 class="font-black text-sm text-foreground uppercase tracking-tight">{{ seccion.nombre }}</h4>
                    </div>
                    <div class="font-mono text-xs font-black text-primary">
                      Subtotal: {{ calcularSubtotalSeccion(seccion) }} Pts
                    </div>
                  </div>

                  <div class="divide-y divide-border bg-card">
                    @for (criterio of seccion.criterios; track criterio.id) {
                      <div class="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/10 transition-colors">
                        <div class="flex items-start gap-2.5 min-w-0 flex-1">
                          <span class="font-mono font-black text-primary text-xs shrink-0 mt-0.5">{{ criterio.numero }}</span>
                          <span class="text-xs font-medium text-foreground leading-relaxed">{{ criterio.enunciado }}</span>
                        </div>

                        <!-- Selector de Escala del 1 al 5 -->
                        <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                          @for (puntos of [1, 2, 3, 4, 5]; track puntos) {
                            <button 
                              type="button" 
                              (click)="marcarRespuesta(criterio.id, puntos)"
                              [class]="respuestasMap[criterio.id] === puntos 
                                ? 'bg-primary text-primary-foreground font-black border-primary scale-105 shadow-xs' 
                                : 'bg-muted hover:bg-muted/80 text-foreground font-bold border-border'"
                              class="h-8 w-8 rounded-lg border text-xs flex items-center justify-center transition-all cursor-pointer">
                              {{ puntos }}
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                </div>
              }

              <!-- Observaciones -->
              <div>
                <label class="block text-xs font-bold text-foreground mb-1">
                  Observaciones / Retroalimentación al Docente (Opcional):
                </label>
                <textarea 
                  [(ngModel)]="formObservaciones" 
                  rows="3" 
                  placeholder="Aspectos destacados, recomendaciones o comentarios pedagógicos..."
                  class="w-full bg-card border border-border rounded-xl p-3 text-xs outline-none focus:border-primary placeholder:text-muted-foreground"></textarea>
              </div>

            </div>

            <!-- Modal Footer con Totales en Vivo -->
            <div class="p-4 border-t border-border bg-muted/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              
              <!-- Resumen de Totales -->
              <div class="flex items-center gap-4 text-xs">
                <div>
                  <span class="text-[10px] text-muted-foreground font-bold uppercase block">Puntaje Total</span>
                  <strong class="text-base font-mono font-black text-primary">
                    {{ puntajeTotalCalculado() }} / {{ puntajeMaximoCalculado() }} Pts
                  </strong>
                </div>
                <div class="border-l border-border pl-4">
                  <span class="text-[10px] text-muted-foreground font-bold uppercase block">Porcentaje</span>
                  <strong class="text-base font-mono font-black text-emerald-600">
                    {{ porcentajeCalculado() }}%
                  </strong>
                </div>
              </div>

              <!-- Botones de Acción -->
              <div class="flex items-center justify-end gap-2">
                <button 
                  type="button" 
                  (click)="cerrarModalEvaluacion()"
                  class="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold transition-colors">
                  Cancelar
                </button>
                <button 
                  type="button" 
                  (click)="guardarEvaluacion()"
                  [disabled]="guardandoEvaluacion() || !formularioCompleto()"
                  class="px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground text-xs font-black transition-all shadow-xs flex items-center gap-2 cursor-pointer">
                  @if (guardandoEvaluacion()) {
                    <i class="pi pi-spin pi-spinner text-xs"></i>
                    <span>Guardando...</span>
                  } @else {
                    <i class="pi pi-check text-xs"></i>
                    <span>Guardar Evaluación</span>
                  }
                </button>
              </div>

            </div>

          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL / FICHA OFICIAL DE EVALUACIÓN (CARGANDO)                      -->
      <!-- =================================================================== -->
      @if (cargandoFichaOficial()) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div class="bg-card border border-border rounded-2xl p-6 shadow-2xl flex items-center gap-3 text-foreground">
            <i class="pi pi-spin pi-spinner text-purple-700 text-xl"></i>
            <span class="text-xs font-bold">Cargando Ficha Oficial de Evaluación por Asignatura...</span>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL / FICHA OFICIAL DE EVALUACIÓN POR ASIGNATURA                  -->
      <!-- =================================================================== -->
      @if (fichaOficial(); as ficha) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-4xl w-full max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            
            <!-- Barra superior del modal -->
            <div class="p-4 border-b border-border flex items-center justify-between bg-muted/30">
              <span class="text-xs font-black text-foreground uppercase tracking-wider flex items-center gap-1.5">
                <i class="pi pi-file-check text-purple-700 text-sm"></i> Ficha Oficial de Evaluación Docente por Asignatura
              </span>
              <div class="flex items-center gap-2">
                <button 
                  type="button" 
                  (click)="descargarFichaOficialPdf(ficha)" 
                  class="px-3.5 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer">
                  <i class="pi pi-file-pdf text-red-600"></i> Descargar Ficha PDF
                </button>
                <button 
                  type="button" 
                  (click)="fichaOficial.set(null)" 
                  class="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center cursor-pointer">
                  <i class="pi pi-times"></i>
                </button>
              </div>
            </div>

            <!-- Contenido de la Ficha (Estilo UNITEPC Oficial) -->
            <div id="ficha-evaluacion-print" class="p-6 sm:p-8 overflow-y-auto space-y-6 text-foreground bg-white text-black font-sans">
              
              <!-- Cabecera Oficial UNITEPC -->
              <div class="text-center border-b border-gray-200 pb-4">
                <img src="assets/logo_unitepc_clean.png" alt="UNITEPC" class="h-10 mx-auto mb-2 object-contain" />
                <h2 class="text-lg font-black tracking-wide uppercase text-gray-900">EVALUACIÓN DE LA COMPETENCIA DOCENTE</h2>
                <p class="text-xs text-gray-600 font-bold mt-0.5">UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC</p>
                <div class="flex items-center justify-center gap-2 mt-2">
                  <span class="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900 text-[10px] font-black uppercase">
                    Ficha Oficial por Asignatura · Gestión {{ ficha.gestion }}
                  </span>
                  @if (ficha.directorInstrumentoTitulo) {
                    <span class="px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold">
                      {{ ficha.directorInstrumentoTitulo }}
                    </span>
                  }
                </div>
              </div>

              <!-- DATOS GENERALES -->
              <div class="border border-gray-200 rounded-xl p-4 bg-gray-50/50 space-y-2 text-xs">
                <h4 class="font-black text-[11px] uppercase tracking-wider text-purple-900 border-b border-gray-200 pb-1 flex items-center gap-1.5">
                  <i class="pi pi-info-circle text-xs"></i> DATOS GENERALES DE LA ASIGNATURA Y DEL DOCENTE
                </h4>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div><strong class="text-gray-600">FACULTAD / CARRERA:</strong> <span class="font-bold text-gray-900">{{ ficha.carreraNombre }} ({{ ficha.carreraCodigo }})</span></div>
                  <div><strong class="text-gray-600">SEDE ACADÉMICA:</strong> <span class="font-bold text-gray-900">{{ ficha.sedeNombre }}</span></div>
                  <div><strong class="text-gray-600">ASIGNATURA:</strong> <span class="font-bold text-gray-900">{{ ficha.materiaNombre }} ({{ ficha.materiaCodigo }}) · Grupo {{ ficha.grupoCodigo }}</span></div>
                  <div><strong class="text-gray-600">DOCENTE EVALUADO:</strong> <span class="font-bold text-gray-900">{{ ficha.docenteNombre }} (C.I. {{ ficha.docenteCi || '—' }})</span></div>
                  <div><strong class="text-gray-600">FECHA DE EVALUACIÓN:</strong> <span class="font-bold text-gray-900">{{ ficha.directorFechaEvaluacion || '—' }} {{ ficha.directorHoraEvaluacion || '' }}</span></div>
                  <div><strong class="text-gray-600">DIRECTOR DE CARRERA:</strong> <span class="font-bold text-gray-900">{{ ficha.directorCarreraNombre || ficha.directorEvaluadorNombre || 'Director de Carrera' }}</span></div>
                </div>
              </div>

              <!-- RESUMEN CONSOLIDADO INSTITUCIONAL (100 PTS) -->
              <div class="border border-purple-200 bg-purple-50/40 rounded-xl p-4 space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-purple-100 pb-2">
                  <span class="text-xs font-black uppercase text-purple-900 tracking-wider">
                    CONSOLIDADO INSTITUCIONAL DE RATIFICACIÓN (100 PUNTOS)
                  </span>
                  <div class="flex items-center gap-2">
                    <span [class]="ficha.estadoRatificacion === 'RATIFICADO' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-rose-100 text-rose-800 border-rose-300'" class="px-3 py-1 rounded-full text-xs font-black uppercase border flex items-center gap-1 shadow-2xs">
                      <i [class]="ficha.estadoRatificacion === 'RATIFICADO' ? 'pi pi-check-circle' : 'pi pi-times-circle'"></i>
                      <span>{{ ficha.estadoRatificacion === 'RATIFICADO' ? 'RATIFICADO' : 'NO RATIFICADO' }}</span>
                    </span>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                  <div class="p-3 bg-white border border-gray-200 rounded-lg shadow-2xs">
                    <span class="block text-[10px] font-bold uppercase text-gray-500">1. Calificación Director (50%)</span>
                    <strong class="text-base font-black text-gray-900 font-mono">{{ ficha.directorPuntos50 }} / 50 Pts</strong>
                  </div>
                  <div class="p-3 bg-white border border-gray-200 rounded-lg shadow-2xs">
                    <span class="block text-[10px] font-bold uppercase text-gray-500">2. Calificación Estudiantes (50%)</span>
                    <strong class="text-base font-black text-gray-900 font-mono">{{ ficha.estudiantesPuntos50 }} / 50 Pts</strong>
                    <span class="block text-[10px] text-gray-500 mt-0.5">{{ ficha.totalEstudiantesEvaluaron }} estudiantes evaluaron</span>
                  </div>
                  <div class="p-3 bg-white border border-purple-300 rounded-lg shadow-2xs">
                    <span class="block text-[10px] font-black uppercase text-purple-800">Nota Final Consolidada</span>
                    <strong class="text-xl font-black text-purple-900 font-mono">{{ ficha.puntajeFinal100 }} / 100 Pts</strong>
                  </div>
                </div>

                @if (ficha.ratificacionModificadaManualmente) {
                  <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <i class="pi pi-exclamation-triangle text-amber-700 mt-0.5"></i>
                    <div>
                      <span class="font-black">Modificación Administrativa Registrada:</span>
                      <p class="text-[11px] text-amber-800 mt-0.5">
                        Por: <strong>{{ ficha.ratificacionModificadoPor }}</strong> · Motivo: <em>{{ ficha.ratificacionMotivo }}</em>
                      </p>
                    </div>
                  </div>
                }
              </div>

              <!-- 1. COMPONENTE DIRECTOR (MÁX 50 PTS) -->
              <div class="border border-gray-200 rounded-xl p-4 space-y-3 text-xs bg-white">
                <div class="flex items-center justify-between border-b border-gray-200 pb-2">
                  <h4 class="font-black text-[11px] uppercase tracking-wider text-gray-800">
                    1. EVALUACIÓN DEL DIRECTOR DE CARRERA (MÁXIMO 50 PUNTOS)
                  </h4>
                  <span class="font-mono font-black text-xs text-purple-900 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                    Subtotal: {{ ficha.directorPuntos50 }} / 50 Pts
                  </span>
                </div>

                <div class="grid grid-cols-3 gap-2 py-1">
                  <div class="p-2.5 border border-gray-200 rounded-lg bg-gray-50 text-center">
                    <span class="block text-[10px] text-gray-500 font-bold uppercase">Competencia Actitudinal</span>
                    <strong class="text-sm font-black font-mono text-gray-900">{{ ficha.directorPuntajeActitudinal }} Pts</strong>
                  </div>
                  <div class="p-2.5 border border-gray-200 rounded-lg bg-gray-50 text-center">
                    <span class="block text-[10px] text-gray-500 font-bold uppercase">Competencia Procedimental</span>
                    <strong class="text-sm font-black font-mono text-gray-900">{{ ficha.directorPuntajeProcedimental }} Pts</strong>
                  </div>
                  <div class="p-2.5 border border-gray-200 rounded-lg bg-gray-50 text-center">
                    <span class="block text-[10px] text-gray-500 font-bold uppercase">Competencia Cognitiva</span>
                    <strong class="text-sm font-black font-mono text-gray-900">{{ ficha.directorPuntajeCognitivo }} Pts</strong>
                  </div>
                </div>

                <!-- Campos Editables del Director: Observaciones y Retroalimentación -->
                <div class="space-y-3 pt-2">
                  <div>
                    <label class="block text-[11px] font-bold text-gray-700 uppercase mb-1">
                      Observaciones del Director de Carrera:
                    </label>
                    <textarea 
                      [(ngModel)]="textoObsDirector"
                      [disabled]="!puedeEditarObservacionesDirector()"
                      rows="2"
                      placeholder="Ingrese observaciones pertinentes sobre el desempeño de la materia..."
                      class="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-gray-50/50 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-purple-600 disabled:opacity-75 disabled:cursor-not-allowed"></textarea>
                  </div>

                  <div>
                    <label class="block text-[11px] font-bold text-gray-700 uppercase mb-1">
                      Observaciones del Director de Académica:
                    </label>
                    <textarea 
                      [(ngModel)]="textoRetroalimentacionDirector"
                      [disabled]="!puedeEditarObservacionesDirector()"
                      rows="2"
                      placeholder="Ingrese observaciones del Director de Académica y recomendaciones para el docente..."
                      class="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-gray-50/50 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-purple-600 disabled:opacity-75 disabled:cursor-not-allowed"></textarea>
                  </div>

                  @if (puedeEditarObservacionesDirector() && ficha.directorEvaluado) {
                    <div class="flex justify-end">
                      <button 
                        type="button" 
                        (click)="guardarObservacionesDirector()"
                        [disabled]="guardandoObsDirector()"
                        class="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait">
                        @if (guardandoObsDirector()) {
                          <i class="pi pi-spin pi-spinner text-xs"></i>
                          <span>Guardando...</span>
                        } @else {
                          <i class="pi pi-save text-xs"></i>
                          <span>Guardar Observaciones</span>
                        }
                      </button>
                    </div>
                  }
                </div>
              </div>

              <!-- 2. COMPONENTE ESTUDIANTES (MÁX 50 PTS) - SOLO VALORES -->
              <div class="border border-gray-200 rounded-xl p-4 space-y-3 text-xs bg-white">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-gray-200 pb-2">
                  <div>
                    <h4 class="font-black text-[11px] uppercase tracking-wider text-gray-800">
                      2. EVALUACIÓN DE LOS ESTUDIANTES POR ÁREAS - SOLO VALORES (MÁXIMO 50 PUNTOS)
                    </h4>
                    <p class="text-[10px] text-gray-500">
                      Participación: <strong>{{ ficha.totalEstudiantesEvaluaron }}</strong> de <strong>{{ ficha.totalEstudiantesMatriculados }}</strong> estudiantes inscritos (<strong>{{ ficha.estudiantesParticipacionPorcentaje }}%</strong>)
                    </p>
                  </div>
                  <span class="font-mono font-black text-xs text-purple-900 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 self-start sm:self-center">
                    Subtotal: {{ ficha.estudiantesPuntos50 }} / 50 Pts ({{ ficha.estudiantesPromedioPorcentaje }}%)
                  </span>
                </div>

                <!-- Tabla de 5 Dimensiones / Áreas Numéricas -->
                <div class="overflow-x-auto border border-gray-200 rounded-lg">
                  <table class="w-full text-left text-xs">
                    <thead class="bg-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-600 border-b border-gray-200">
                      <tr>
                        <th class="py-2 px-3">#</th>
                        <th class="py-2 px-3">Dimensión / Área Oficial UNITEPC</th>
                        <th class="py-2 px-3 text-center">Puntaje Obtenido</th>
                        <th class="py-2 px-3 text-center">Máximo</th>
                        <th class="py-2 px-3 text-center">Porcentaje (%)</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-200">
                      @for (area of ficha.estudiantesPuntajePorAreas; track area.areaCodigo; let idx = $index) {
                        <tr class="hover:bg-gray-50/50">
                          <td class="py-2 px-3 font-mono font-bold text-gray-500">{{ idx + 1 }}</td>
                          <td class="py-2 px-3 font-bold text-gray-900">{{ area.areaNombre }}</td>
                          <td class="py-2 px-3 text-center font-mono font-black text-purple-900">{{ area.puntajePromedio | number:'1.1-2' }} Pts</td>
                          <td class="py-2 px-3 text-center font-mono text-gray-500">{{ area.puntajeMaximo | number:'1.0-0' }} Pts</td>
                          <td class="py-2 px-3 text-center">
                            <span class="font-mono font-bold text-gray-800 bg-gray-100 px-2 py-0.5 rounded-full text-[11px]">
                              {{ area.porcentaje }}%
                            </span>
                          </td>
                        </tr>
                      }
                      @if (ficha.estudiantesPuntajePorAreas.length === 0) {
                        <tr>
                          <td colspan="5" class="py-4 text-center text-gray-500 italic">
                            Aún no se registran evaluaciones por parte de los estudiantes para esta asignatura.
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- 3. OBSERVACIONES DE TERCEROS (VICERRECTORADO / AUTORIDADES) -->
              <div class="border border-gray-200 rounded-xl p-4 space-y-3 text-xs bg-white">
                <div class="flex items-center justify-between border-b border-gray-200 pb-2">
                  <h4 class="font-black text-[11px] uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                    <i class="pi pi-comments text-purple-700"></i> OBSERVACIONES DE TERCEROS Y AUTORIDADES (VICERRECTORADO)
                  </h4>
                  <span class="text-[10px] text-gray-500 font-bold">
                    {{ ficha.observacionesTerceros.length }} observación(es) registrada(s)
                  </span>
                </div>

                <!-- Validaciones y Observaciones Multinivel (con Respaldo PDF) -->
                @if (ficha.validacionesRoles && ficha.validacionesRoles.length > 0) {
                  <div class="space-y-2">
                    <span class="text-[10px] font-black uppercase tracking-wider text-gray-500 block">
                      Validaciones y Observaciones Multinivel (Respaldos PDF):
                    </span>
                    @for (val of ficha.validacionesRoles; track val.nivelRol) {
                      <div class="p-3 rounded-lg border space-y-1.5"
                           [class]="val.estado === 'OBSERVADO' ? 'border-rose-200 bg-rose-50/50' : 'border-emerald-200 bg-emerald-50/40'">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded text-[9px] font-black uppercase"
                                  [class]="val.estado === 'OBSERVADO' ? 'bg-rose-100 text-rose-800 border border-rose-300' : 'bg-emerald-100 text-emerald-800 border border-emerald-300'">
                              {{ val.estado }}
                            </span>
                            <span class="font-black text-gray-900 text-[11px]">
                              {{ val.nivelRol === 'DIRECTOR_CARRERA' ? 'Director de Carrera' : (val.nivelRol === 'DIRECTOR_ACADEMICO' ? 'Director de Académica' : 'Vicerrectorado Institucional') }}
                            </span>
                            @if (val.usuarioNombre) {
                              <span class="text-[10px] text-gray-600 font-semibold">· {{ val.usuarioNombre }}</span>
                            }
                          </div>
                          @if (val.actualizadoEn) {
                            <span class="text-[10px] text-gray-500">{{ val.actualizadoEn | date:'dd/MM/yyyy HH:mm' }}</span>
                          }
                        </div>

                        @if (val.observacion) {
                          <p class="text-gray-800 leading-relaxed">{{ val.observacion }}</p>
                        }

                        @if (val.adjuntoPdfNombre && val.adjuntoPdfUrl) {
                          <div class="pt-1 flex items-center justify-between border-t border-gray-200/70">
                            <span class="text-[10px] font-mono text-gray-600 flex items-center gap-1 truncate">
                              <i class="pi pi-file-pdf text-rose-600"></i>
                              {{ val.adjuntoPdfNombre }}
                            </span>
                            <button 
                              type="button"
                              (click)="abrirUrlPdf(val.adjuntoPdfUrl)"
                              class="text-[10px] font-bold text-purple-700 hover:underline flex items-center gap-1 shrink-0 ml-2 cursor-pointer">
                              <i class="pi pi-external-link text-[9px]"></i>
                              Ver PDF
                            </button>
                          </div>
                        }
                      </div>
                    }
                  </div>
                }

                <!-- Lista de observaciones previas de terceros -->
                @if (ficha.observacionesTerceros.length > 0) {
                  <div class="space-y-2">
                    @for (obs of ficha.observacionesTerceros; track obs.id) {
                      <div class="p-3 rounded-lg border border-gray-200 bg-gray-50/60 space-y-1">
                        <div class="flex items-center justify-between">
                          <span class="font-black text-gray-900 text-[11px]">
                            {{ obs.usuarioNombre }} <span class="text-purple-700 font-bold">· {{ obs.tituloFirma || obs.usuarioRol }}</span>
                          </span>
                          <span class="text-[10px] text-gray-500">{{ obs.fechaActualizacion || obs.fechaRegistro }}</span>
                        </div>
                        <p class="text-gray-800 leading-relaxed">{{ obs.observacion }}</p>
                      </div>
                    }
                  </div>
                } @else if (!ficha.validacionesRoles || ficha.validacionesRoles.length === 0) {
                  <p class="text-gray-500 italic text-center py-2">
                    No existen observaciones de vicerrectores o terceros registradas en esta asignatura.
                  </p>
                }

                <!-- Formulario para ingresar / actualizar observación de tercero -->
                @if (puedeDejarObservacionTercero()) {
                  <div class="border-t border-gray-200 pt-3 space-y-2">
                    <label class="block text-[11px] font-bold text-purple-900 uppercase">
                      Registrar Observación Institucional sobre esta Asignatura:
                    </label>
                    <textarea 
                      [(ngModel)]="textoNuevaObsTercero"
                      rows="2"
                      placeholder="Escriba aquí su observación institucional sobre el docente o la asignatura..."
                      class="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-white text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-purple-600 shadow-2xs"></textarea>
                    <div class="flex justify-end">
                      <button 
                        type="button" 
                        (click)="guardarObservacionTercero()"
                        [disabled]="guardandoObsTercero()"
                        class="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait">
                        @if (guardandoObsTercero()) {
                          <i class="pi pi-spin pi-spinner text-xs"></i>
                          <span>Guardando...</span>
                        } @else {
                          <i class="pi pi-check text-xs"></i>
                          <span>Guardar Observación de Autoridad</span>
                        }
                      </button>
                    </div>
                  </div>
                }
              </div>

              <!-- 4. BASE DE FIRMAS OFICIALES -->
              <div class="pt-6 border-t border-gray-200">
                <h4 class="text-center font-black text-[10px] uppercase tracking-wider text-gray-500 mb-8">
                  VALIDACIÓN OFICIAL Y CONFORMIDAD INSTITUCIONAL
                </h4>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-6 text-center text-xs">
                  <!-- Firma Docente -->
                  <div class="flex flex-col justify-end">
                    <div class="border-t border-gray-400 mx-auto w-36 pt-2"></div>
                    <strong class="text-[11px] text-gray-900 block">DOCENTE EVALUADO</strong>
                    <span class="text-[10px] text-gray-600 block">{{ ficha.docenteNombre }}</span>
                  </div>

                  <!-- Firma Director -->
                  <div class="flex flex-col justify-end">
                    <div class="border-t border-gray-400 mx-auto w-36 pt-2"></div>
                    <strong class="text-[11px] text-gray-900 block">DIRECTOR DE CARRERA</strong>
                    <span class="text-[10px] text-gray-600 block">{{ ficha.directorCarreraNombre || ficha.directorEvaluadorNombre || 'Director de Carrera' }}</span>
                  </div>

                  <!-- Firmas de Autoridades Configuradas (Vicerrectores / Talento Humano) -->
                  @for (fo of ficha.firmantesOficiales; track fo.usuarioId) {
                    <div class="flex flex-col justify-end">
                      <div class="border-t border-gray-400 mx-auto w-36 pt-2"></div>
                      <strong class="text-[11px] text-gray-900 block">{{ fo.tituloFirma || fo.rol }}</strong>
                      <span class="text-[10px] text-gray-600 block">{{ fo.nombreCompleto }}</span>
                    </div>
                  }
                </div>
              </div>

            </div>

          </div>
        </div>
      }

      <!-- MODAL CONFIRMAR RESTABLECER (ADMIN) -->
      @if (materiaParaRestablecer(); as item) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div class="flex items-center gap-3 text-red-600">
              <div class="h-10 w-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-lg shrink-0">
                <i class="pi pi-exclamation-triangle"></i>
              </div>
              <div>
                <h3 class="text-sm font-black text-foreground">¿Restablecer evaluación docente?</h3>
                <p class="text-[11px] text-muted-foreground">Acción exclusiva para Administrador</p>
              </div>
            </div>
            <p class="text-xs text-muted-foreground leading-relaxed">
              Se eliminará la calificación actual de <strong>{{ item.doc.docenteNombre }}</strong> en la asignatura <strong>{{ item.mat.materiaNombre }}</strong>.
              La materia volverá a quedar en estado <strong>Pendiente</strong> para que el Director de Carrera pueda evaluarla nuevamente desde cero.
            </p>
            <div class="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button 
                type="button" 
                (click)="materiaParaRestablecer.set(null)"
                class="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted text-foreground">
                Cancelar
              </button>
              <button 
                type="button" 
                (click)="ejecutarRestablecer()"
                [disabled]="guardandoEvaluacion()"
                class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-undo"></i>
                <span>Sí, Restablecer</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL VER CRITERIOS DEL TEST -->
      @if (instrumentoParaVer(); as inst) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div class="p-4 border-b border-border flex items-center justify-between bg-muted/40">
              <div>
                <h3 class="text-sm font-black text-foreground">{{ inst.titulo }}</h3>
                <p class="text-[11px] text-muted-foreground">Código: {{ inst.codigo }} · {{ inst.totalCriterios }} indicadores oficiales</p>
              </div>
              <button (click)="instrumentoParaVer.set(null)" class="h-8 w-8 rounded-lg border border-border flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 overflow-y-auto space-y-4">
              @for (sec of inst.secciones; track sec.id) {
                <div class="border border-border rounded-xl p-3.5 bg-muted/20 space-y-2">
                  <h4 class="text-xs font-black text-primary uppercase flex items-center gap-2">
                    <span class="h-5 w-5 rounded bg-primary/10 text-primary flex items-center justify-center text-[10px]">{{ sec.orden }}</span>
                    <span>{{ sec.nombre }}</span>
                  </h4>
                  <ul class="text-xs space-y-1.5 pl-6 list-disc text-muted-foreground">
                    @for (crit of sec.criterios; track crit.id) {
                      <li>
                        <strong class="text-foreground font-mono">{{ crit.numero }}:</strong> {{ crit.enunciado }}
                      </li>
                    }
                  </ul>
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL CREAR / EDITAR INSTRUMENTO DE EVALUACIÓN (ADMIN)              -->
      <!-- =================================================================== -->
      @if (modalCrearInstrumento()) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            
            <!-- Modal Header -->
            <div class="p-5 border-b border-border bg-muted/40 flex items-start justify-between gap-4">
              <div>
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-primary/10 text-primary font-black text-[10px] tracking-wide uppercase">
                    Configuración de Instrumentos
                  </span>
                  <h3 class="text-base sm:text-lg font-black text-foreground">
                    {{ modoEdicionInstrumento() ? 'Editar Instrumento de Evaluación' : 'Crear Nuevo Instrumento de Evaluación' }}
                  </h3>
                </div>
                <p class="text-xs text-muted-foreground mt-1">
                  Define los datos generales, dimensiones y preguntas/criterios del test. <strong>Solo 1 test puede estar vigente a la vez.</strong>
                </p>
              </div>

              <button 
                type="button" 
                (click)="cerrarModalCrearInstrumento()"
                class="h-8 w-8 rounded-lg border border-border flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <!-- Modal Body (Scrollable) -->
            <div class="p-5 overflow-y-auto space-y-6">
              
              <!-- Barra de Acciones Rápidas de Creación -->
              <div class="bg-primary/5 border border-primary/20 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <i class="pi pi-bolt"></i>
                  <span>Opciones rápidas para armar el test:</span>
                </div>
                <div class="flex items-center gap-2">
                  <button 
                    type="button" 
                    (click)="clonarDesdeVigente()"
                    title="Carga las 3 dimensiones y 20 criterios oficiales como base para no tipear desde cero"
                    class="px-2.5 py-1.5 rounded-lg border border-primary/30 bg-card hover:bg-primary/10 text-primary font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors">
                    <i class="pi pi-copy"></i>
                    <span>Clonar del Test Vigente</span>
                  </button>

                  <button 
                    type="button" 
                    (click)="mostrarPanelImportar.set(!mostrarPanelImportar())"
                    class="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors">
                    <i class="pi pi-file-import"></i>
                    <span>{{ mostrarPanelImportar() ? 'Ocultar Importador' : 'Importar Preguntas' }}</span>
                  </button>

                  <button 
                    type="button" 
                    (click)="limpiarFormularioInstrumento()"
                    class="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors">
                    <i class="pi pi-refresh"></i>
                    <span>Limpiar</span>
                  </button>
                </div>
              </div>

              <!-- Panel Desplegable de Importación por Texto / Archivo -->
              @if (mostrarPanelImportar()) {
                <div class="border border-border rounded-xl p-4 bg-muted/30 space-y-3 animate-in fade-in">
                  <div class="flex items-center justify-between">
                    <div>
                      <h4 class="text-xs font-black text-foreground uppercase tracking-wider flex items-center gap-2">
                        <i class="pi pi-file-edit text-primary"></i>
                        <span>Importador rápido de preguntas / criterios</span>
                      </h4>
                      <p class="text-[11px] text-muted-foreground mt-0.5">
                        Pega texto con dimensiones entre corchetes <code class="bg-muted px-1 rounded">[Competencia ...]</code> y criterios numerados <code class="bg-muted px-1 rounded">1. ...</code>, o sube un archivo <code class="bg-muted px-1 rounded">.txt</code>.
                      </p>
                    </div>
                    <label class="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs">
                      <i class="pi pi-upload text-primary"></i>
                      <span>Subir archivo .txt</span>
                      <input type="file" accept=".txt,.json,.csv" (change)="onArchivoImportarSeleccionado($event)" class="hidden" />
                    </label>
                  </div>

                  <textarea 
                    [(ngModel)]="textoImportarPreguntas"
                    rows="6"
                    placeholder="Ejemplo:&#10;[Competencia Actitudinal]&#10;1. Cumple puntualmente con el inicio de sus clases.&#10;2. Demuestra empatía y respeto con los estudiantes.&#10;&#10;[Competencia Procedimental]&#10;3. Aplica estrategias dinámicas de enseñanza."
                    class="w-full text-xs font-mono p-3 rounded-lg border border-border bg-card text-foreground focus:ring-2 focus:ring-primary focus:outline-hidden"></textarea>

                  <div class="flex items-center justify-end gap-2">
                    <button 
                      type="button" 
                      (click)="mostrarPanelImportar.set(false)"
                      class="px-3 py-1.5 rounded-lg border border-border text-xs font-bold hover:bg-muted text-foreground">
                      Cancelar
                    </button>
                    <button 
                      type="button" 
                      (click)="parsearTextoImportado()"
                      class="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer">
                      <i class="pi pi-check"></i>
                      <span>Procesar y Cargar Preguntas</span>
                    </button>
                  </div>
                </div>
              }

              <!-- Datos Generales del Test -->
              <div class="space-y-4">
                <h4 class="text-xs font-black text-foreground uppercase tracking-wider flex items-center gap-2">
                  <i class="pi pi-info-circle text-primary"></i>
                  <span>1. Datos Generales del Instrumento</span>
                </h4>

                <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                  
                  <div class="sm:col-span-8 space-y-1">
                    <label class="font-bold text-muted-foreground uppercase text-[10px]">Título del Instrumento *</label>
                    <input 
                      type="text" 
                      [(ngModel)]="formInstTitulo"
                      placeholder="Ej: EVALUACIÓN DE LA COMPETENCIA DOCENTE II-2026"
                      class="w-full p-2.5 rounded-lg border border-border bg-card text-foreground font-bold focus:ring-2 focus:ring-primary focus:outline-hidden" />
                  </div>

                  <div class="sm:col-span-4 space-y-1">
                    <label class="font-bold text-muted-foreground uppercase text-[10px]">Código Identificador *</label>
                    <input 
                      type="text" 
                      [(ngModel)]="formInstCodigo"
                      (input)="formInstCodigo = formInstCodigo.toUpperCase()"
                      placeholder="Ej: EVAL-DIR-2026-V2"
                      class="w-full p-2.5 rounded-lg border border-border bg-card text-foreground font-mono font-bold uppercase focus:ring-2 focus:ring-primary focus:outline-hidden" />
                  </div>

                  <div class="sm:col-span-8 space-y-1">
                    <label class="font-bold text-muted-foreground uppercase text-[10px]">Descripción Institucional</label>
                    <input 
                      type="text" 
                      [(ngModel)]="formInstDescripcion"
                      placeholder="Ej: Instrumento oficial aplicado por Directores de Carrera a la planta docente"
                      class="w-full p-2.5 rounded-lg border border-border bg-card text-foreground focus:ring-2 focus:ring-primary focus:outline-hidden" />
                  </div>

                  <div class="sm:col-span-4 space-y-1">
                    <label class="font-bold text-muted-foreground uppercase text-[10px]">Escala de Valoración</label>
                    <div class="flex items-center gap-2">
                      <span class="text-xs text-muted-foreground font-bold">Mín:</span>
                      <input 
                        type="number" 
                        [(ngModel)]="formInstEscalaMin" 
                        min="1" 
                        max="5"
                        class="w-16 p-2 rounded-lg border border-border bg-card text-center font-bold font-mono" />
                      <span class="text-xs text-muted-foreground font-bold">Máx:</span>
                      <input 
                        type="number" 
                        [(ngModel)]="formInstEscalaMax" 
                        min="2" 
                        max="10"
                        class="w-16 p-2 rounded-lg border border-border bg-card text-center font-bold font-mono" />
                    </div>
                  </div>

                  <div class="sm:col-span-12 pt-2">
                    <label class="flex items-center gap-3 p-3 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer select-none">
                      <input 
                        type="checkbox" 
                        [(ngModel)]="formInstPonerEnVigencia"
                        class="h-4 w-4 rounded text-primary focus:ring-primary" />
                      <div>
                        <strong class="text-xs text-foreground block">Poner este instrumento en VIGENCIA inmediatamente</strong>
                        <span class="text-[11px] text-muted-foreground">Si se activa, pasará a ser el test oficial que aplican los Directores de Carrera en todo el sistema.</span>
                      </div>
                    </label>
                  </div>

                </div>
              </div>

              <!-- Dimensiones y Criterios -->
              <div class="space-y-4 pt-2">
                <div class="flex items-center justify-between border-b border-border pb-2">
                  <div class="flex items-center gap-2">
                    <h4 class="text-xs font-black text-foreground uppercase tracking-wider flex items-center gap-2">
                      <i class="pi pi-list text-primary"></i>
                      <span>2. Dimensiones y Criterios / Preguntas</span>
                    </h4>
                    <span class="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono font-bold text-[10px]">
                      {{ totalCriteriosFormulario() }} preguntas en {{ formInstSecciones.length }} dimensiones
                    </span>
                  </div>

                  <button 
                    type="button" 
                    (click)="agregarSeccion()"
                    class="px-2.5 py-1 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary font-bold text-xs inline-flex items-center gap-1 cursor-pointer">
                    <i class="pi pi-plus text-[10px]"></i>
                    <span>Agregar Dimensión</span>
                  </button>
                </div>

                @if (formInstSecciones.length === 0) {
                  <div class="p-8 text-center border-2 border-dashed border-border rounded-xl text-muted-foreground text-xs space-y-2">
                    <i class="pi pi-inbox text-3xl text-muted-foreground/50"></i>
                    <p>No hay dimensiones definidas aún. Agrega una dimensión o usa las opciones rápidas arriba.</p>
                    <button 
                      type="button" 
                      (click)="agregarSeccion()"
                      class="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs">
                      + Crear Primera Dimensión
                    </button>
                  </div>
                } @else {
                  <div class="space-y-4">
                    @for (sec of formInstSecciones; track $index; let sIdx = $index) {
                      <div class="border border-border rounded-xl bg-card shadow-2xs overflow-hidden">
                        
                        <!-- Encabezado de la Dimensión -->
                        <div class="p-3 bg-muted/40 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div class="flex items-center gap-2 flex-1">
                            <span class="h-6 w-6 rounded bg-primary text-primary-foreground font-black text-xs flex items-center justify-center shrink-0">
                              {{ sIdx + 1 }}
                            </span>
                            <input 
                              type="text" 
                              [(ngModel)]="sec.nombre" 
                              placeholder="Nombre de la dimensión (ej: Competencia Actitudinal)" 
                              class="font-bold text-xs p-1.5 rounded border border-border bg-card text-foreground flex-1 focus:ring-1 focus:ring-primary" />
                            <input 
                              type="text" 
                              [(ngModel)]="sec.codigo" 
                              placeholder="Código (ej: SEC-1)" 
                              class="font-mono text-[11px] p-1.5 rounded border border-border bg-card text-muted-foreground w-24 uppercase" />
                          </div>

                          <div class="flex items-center gap-2 self-end sm:self-center">
                            <span class="text-[10px] text-muted-foreground font-bold">
                              {{ sec.criterios.length }} criterios
                            </span>
                            <button 
                              type="button" 
                              (click)="agregarCriterio(sIdx)"
                              class="px-2 py-1 rounded bg-card hover:bg-muted border border-border text-foreground font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer">
                              <i class="pi pi-plus text-[9px] text-primary"></i>
                              <span>Pregunta</span>
                            </button>
                            @if (formInstSecciones.length > 1) {
                              <button 
                                type="button" 
                                (click)="eliminarSeccion(sIdx)"
                                title="Eliminar esta dimensión completa"
                                class="h-7 w-7 rounded border border-red-200 text-red-600 hover:bg-red-50 flex items-center justify-center text-xs cursor-pointer">
                                <i class="pi pi-trash text-[10px]"></i>
                              </button>
                            }
                          </div>
                        </div>

                        <!-- Lista de Criterios de la Dimensión -->
                        <div class="p-3 space-y-2">
                          @for (crit of sec.criterios; track $index; let cIdx = $index) {
                            <div class="flex items-start gap-2 group">
                              <input 
                                type="text" 
                                [(ngModel)]="crit.numero" 
                                placeholder="#" 
                                class="w-10 p-1.5 rounded border border-border bg-muted/20 font-mono font-bold text-xs text-center shrink-0" />
                              <textarea 
                                [(ngModel)]="crit.enunciado" 
                                rows="2"
                                placeholder="Enunciado de la pregunta o indicador de desempeño docente..." 
                                class="flex-1 p-2 rounded border border-border bg-card text-xs text-foreground focus:ring-1 focus:ring-primary focus:outline-hidden resize-y"></textarea>
                              <button 
                                type="button" 
                                (click)="eliminarCriterio(sIdx, cIdx)"
                                title="Eliminar este criterio"
                                class="h-8 w-8 rounded border border-border text-muted-foreground hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer transition-colors">
                                <i class="pi pi-times text-xs"></i>
                              </button>
                            </div>
                          }

                          <div class="pt-1">
                            <button 
                              type="button" 
                              (click)="agregarCriterio(sIdx)"
                              class="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer">
                              <i class="pi pi-plus text-[10px]"></i>
                              <span>Agregar otro criterio a esta dimensión</span>
                            </button>
                          </div>
                        </div>

                      </div>
                    }
                  </div>
                }

              </div>

            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-between gap-3">
              <div class="text-xs text-muted-foreground">
                <span class="font-bold text-foreground">{{ formInstSecciones.length }}</span> dimensiones · 
                <span class="font-bold text-foreground">{{ totalCriteriosFormulario() }}</span> preguntas en total
              </div>

              <div class="flex items-center gap-2">
                <button 
                  type="button" 
                  (click)="cerrarModalCrearInstrumento()"
                  class="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted text-foreground">
                  Cancelar
                </button>
                <button 
                  type="button" 
                  (click)="guardarNuevoInstrumento()"
                  [disabled]="guardandoInstrumento()"
                  class="px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-black shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-50">
                  @if (guardandoInstrumento()) {
                    <i class="pi pi-spin pi-spinner"></i>
                    <span>Guardando Instrumento...</span>
                  } @else {
                    <i class="pi pi-check"></i>
                    <span>Guardar Instrumento</span>
                  }
                </button>
              </div>
            </div>

          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL VER MATERIAS Y AVANCE DEL ESTUDIANTE                            -->
      <!-- =================================================================== -->
      @if (estudianteSeleccionado(); as est) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border bg-muted/40 flex items-start justify-between gap-4">
              <div>
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-primary/10 text-primary font-black text-[10px] tracking-wide uppercase">
                    Detalle de Evaluación Estudiantil
                  </span>
                  <h3 class="text-base font-black text-foreground">{{ est.estudianteNombre }}</h3>
                </div>
                <p class="text-xs text-muted-foreground mt-1">
                  C.I. / Cód: <strong class="text-foreground font-mono">{{ est.estudianteCodigo }}</strong> · 
                  Avance: <strong class="text-primary font-mono">{{ est.materiasEvaluadas }} de {{ est.totalMaterias }} ({{ est.porcentajeAvance }}%)</strong>
                </p>
              </div>
              <button 
                type="button" 
                (click)="estudianteSeleccionado.set(null)"
                class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer transition-colors">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <!-- Modal Body: Asignaturas -->
            <div class="p-5 overflow-y-auto space-y-3 flex-1">
              @for (mat of est.materias; track mat.materiaCodigo + mat.docenteNombre) {
                <div class="p-3.5 rounded-xl border flex items-center justify-between gap-3 shadow-2xs"
                     [class]="mat.evaluada ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50' : 'bg-muted/40 border-border'">
                  <div class="space-y-0.5">
                    <div class="flex items-center gap-2">
                      <span class="font-mono text-[10px] px-1.5 py-0.2 rounded font-black"
                            [class]="mat.evaluada ? 'bg-emerald-200/60 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200' : 'bg-muted text-muted-foreground'">
                        {{ mat.materiaCodigo }}
                      </span>
                      @if (mat.grupoCodigo) {
                        <span class="text-[10px] text-muted-foreground font-bold">Grupo: {{ mat.grupoCodigo }}</span>
                      }
                    </div>
                    <h4 class="text-xs font-black text-foreground">{{ mat.materiaNombre }}</h4>
                    <div class="text-[11px] text-muted-foreground flex items-center gap-1">
                      <i class="pi pi-user text-[10px] text-primary"></i>
                      <span>Docente: <strong>{{ mat.docenteNombre }}</strong></span>
                    </div>
                  </div>

                  <div class="text-right shrink-0">
                    @if (mat.evaluada) {
                      <span class="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-black text-[10px] inline-flex items-center gap-1">
                        <i class="pi pi-check text-[9px]"></i> Evaluada
                      </span>
                      @if (mat.fechaEvaluacion) {
                        <div class="text-[9px] text-muted-foreground mt-0.5">
                          {{ mat.fechaEvaluacion | date:'dd/MM/yyyy HH:mm' }}
                        </div>
                      }
                    } @else {
                      <span class="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-black text-[10px] inline-flex items-center gap-1">
                        <i class="pi pi-clock text-[9px]"></i> Pendiente
                      </span>
                    }
                  </div>
                </div>
              }
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex justify-end">
              <button 
                type="button" 
                (click)="estudianteSeleccionado.set(null)"
                class="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted font-bold text-xs text-foreground cursor-pointer shadow-2xs">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: CAMBIAR ESTADO DE RATIFICACIÓN DOCENTE (TH / VICERRECTORADO) -->
      <!-- =================================================================== -->
      @if (ratificacionParaModificar(); as r) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-lg w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border bg-muted/40 flex items-start justify-between gap-4">
              <div>
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-primary/10 text-primary font-black text-[10px] tracking-wide uppercase">
                    Decisión Administrativa
                  </span>
                  <h3 class="text-base font-black text-foreground">Modificar Ratificación</h3>
                </div>
                <p class="text-xs text-muted-foreground mt-0.5">
                  Cambio manual de estado de ratificación con justificación y auditoría obligatoria.
                </p>
              </div>
              <button 
                type="button" 
                (click)="cerrarModalModificarRatificacion()"
                class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer transition-colors">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <!-- Modal Body -->
            <div class="p-5 space-y-4 text-xs">
              <!-- Datos de la Asignatura y Docente -->
              <div class="bg-muted/40 border border-border rounded-xl p-3.5 space-y-1.5">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Docente</span>
                  <strong class="text-foreground">{{ r.docenteNombre }}</strong>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Materia / Grupo</span>
                  <span class="font-bold text-foreground">{{ r.materiaNombre }} ({{ r.materiaCodigo }}) - G: {{ r.grupoCodigo }}</span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Sede / Carrera</span>
                  <span class="text-muted-foreground">{{ r.sedeCodigo }} · {{ r.carreraNombre || r.carreraCodigo }}</span>
                </div>
                <div class="flex items-center justify-between pt-1 border-t border-border">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Nota Final Consolidada</span>
                  <span class="font-mono font-black text-sm"
                        [class]="r.notaFinal100 >= 71 ? 'text-emerald-600' : 'text-rose-600'">
                    {{ r.notaFinal100 | number:'1.1-1' }} / 100 Pts
                  </span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Estado Calculado por Regla</span>
                  <span class="font-bold" [class]="r.estadoCalculado === 'RATIFICADO' ? 'text-emerald-700' : 'text-rose-700'">
                    {{ r.estadoCalculado === 'RATIFICADO' ? 'RATIFICADO (>=71)' : 'NO RATIFICADO (<=70)' }}
                  </span>
                </div>
              </div>

              <!-- Selector de Nuevo Estado -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-2">
                  Selecciona el Nuevo Estado de Ratificación:
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <button 
                    type="button" 
                    (click)="nuevoEstadoRatificacion.set('RATIFICADO')"
                    [class]="nuevoEstadoRatificacion() === 'RATIFICADO' 
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-black shadow-xs' 
                      : 'bg-card border-border text-muted-foreground hover:bg-muted'"
                    class="p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1">
                    <i class="pi pi-check-circle text-base"></i>
                    <span class="text-xs">RATIFICADO</span>
                  </button>

                  <button 
                    type="button" 
                    (click)="nuevoEstadoRatificacion.set('NO_RATIFICADO')"
                    [class]="nuevoEstadoRatificacion() === 'NO_RATIFICADO' 
                      ? 'bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300 font-black shadow-xs' 
                      : 'bg-card border-border text-muted-foreground hover:bg-muted'"
                    class="p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1">
                    <i class="pi pi-times-circle text-base"></i>
                    <span class="text-xs">NO RATIFICADO</span>
                  </button>
                </div>
              </div>

              <!-- Motivo / Justificación -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                  Motivo / Justificación de la Decisión *
                </label>
                <textarea 
                  [(ngModel)]="motivoModificacionRatificacion"
                  rows="3" 
                  placeholder="Detalla de forma obligatoria el motivo, respaldo o resolución administrativa que fundamenta este cambio..."
                  class="w-full bg-card border border-border rounded-xl p-3 text-xs text-foreground outline-none focus:border-primary placeholder:text-muted-foreground"></textarea>
                <span class="text-[10px] text-muted-foreground block mt-0.5">
                  Mínimo 5 caracteres. Se registrará tu usuario y la fecha para auditoría oficial.
                </span>
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button 
                type="button" 
                (click)="cerrarModalModificarRatificacion()"
                [disabled]="guardandoRatificacion()"
                class="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted font-bold text-xs text-foreground cursor-pointer transition-colors">
                Cancelar
              </button>
              <button 
                type="button" 
                (click)="guardarModificacionRatificacion()"
                [disabled]="guardandoRatificacion() || motivoModificacionRatificacion.trim().length < 5"
                class="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs cursor-pointer transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-50">
                @if (guardandoRatificacion()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                  <span>Guardando...</span>
                } @else {
                  <i class="pi pi-check text-xs"></i>
                  <span>Guardar Ratificación</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: OBSERVACIONES Y VALIDACIÓN MULTINIVEL                        -->
      <!-- =================================================================== -->
      @if (modalObservacionVisible() && itemObservacionSeleccionado(); as item) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-xl w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border flex items-center justify-between">
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-[10px] font-black uppercase tracking-wider text-primary">Validación Oficial por Rol</span>
                  @if (soloLecturaModalObservacion()) {
                    <span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-muted text-muted-foreground border border-border">Solo lectura</span>
                  }
                </div>
                <h3 class="text-base font-black text-foreground">
                  Validación: {{ rolObservacionSeleccionado().replace('_', ' ') }}
                </h3>
              </div>
              <button 
                type="button" 
                (click)="cerrarModalObservacion()"
                class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer transition-colors">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <!-- Modal Body -->
            <div class="p-5 space-y-4 text-xs">
              @if (pendienteDeshabilitarProyeccion()) {
                <div class="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                  <i class="pi pi-exclamation-triangle text-amber-600 text-sm mt-0.5 shrink-0"></i>
                  <div class="leading-relaxed">
                    <strong class="block font-black uppercase text-[10px] tracking-wider text-amber-700 dark:text-amber-300">Observación obligatoria para deshabilitar</strong>
                    <span>Este grupo tiene docente asignado. Indicá el motivo para confirmar la deshabilitación; si cerrás o cancelás sin guardar, el grupo seguirá <strong>Habilitado</strong>.</span>
                  </div>
                </div>
              }
              <!-- Información de la Asignatura -->
              <div class="bg-muted/40 border border-border rounded-xl p-3.5 space-y-1">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Materia / Grupo:</span>
                  <span class="font-bold text-foreground">{{ item.materiaNombre }} ({{ item.materiaCodigo }}) - {{ item.grupoCodigo || 'Sin grupo' }}</span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Docente:</span>
                  <span class="font-bold text-foreground">{{ item.docenteNombre }} (CI: {{ item.docenteCi || 'S/N' }})</span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Sede / Carrera:</span>
                  <span class="text-muted-foreground">{{ item.sedeCodigo }} · {{ item.carreraNombre || item.carreraCodigo }}</span>
                </div>
                @if (validacionRolActual()?.usuarioNombre) {
                  <div class="flex items-center justify-between pt-1.5 mt-1.5 border-t border-border/60">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Registrado por:</span>
                    <span class="font-bold text-primary">
                      {{ validacionRolActual()?.usuarioNombre }}
                      @if (validacionRolActual()?.actualizadoEn) {
                        <span class="text-[10px] font-normal text-muted-foreground ml-1">
                          ({{ validacionRolActual()?.actualizadoEn | date:'dd/MM/yyyy HH:mm' }})
                        </span>
                      }
                    </span>
                  </div>
                }
              </div>

              <!-- Switch / Toggle de Validación -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-2">
                  Estado de la Validación *
                </label>
                <div class="grid grid-cols-2 gap-3">
                  <button 
                    type="button" 
                    [disabled]="soloLecturaModalObservacion()"
                    (click)="estadoObservacionForm.set('VALIDADO')"
                    [class]="estadoObservacionForm() === 'VALIDADO' 
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-black shadow-xs' 
                      : 'bg-card border-border text-muted-foreground hover:bg-muted'"
                    class="p-3 rounded-xl border text-center transition-all cursor-pointer disabled:cursor-default disabled:opacity-80 flex flex-col items-center gap-1">
                    <i class="pi pi-check-circle text-lg text-emerald-600"></i>
                    <span class="text-xs font-bold">VALIDADO (Sin Obs.)</span>
                  </button>

                  <button 
                    type="button" 
                    [disabled]="soloLecturaModalObservacion()"
                    (click)="estadoObservacionForm.set('OBSERVADO')"
                    [class]="estadoObservacionForm() === 'OBSERVADO' 
                      ? 'bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300 font-black shadow-xs' 
                      : 'bg-card border-border text-muted-foreground hover:bg-muted'"
                    class="p-3 rounded-xl border text-center transition-all cursor-pointer disabled:cursor-default disabled:opacity-80 flex flex-col items-center gap-1">
                    <i class="pi pi-exclamation-triangle text-lg text-rose-600"></i>
                    <span class="text-xs font-bold">OBSERVADO</span>
                  </button>
                </div>
              </div>

              <!-- Textarea de Observaciones (Visible cuando OBSERVADO o si ya tiene texto) -->
              @if (estadoObservacionForm() === 'OBSERVADO' || textoObservacionForm().trim().length > 0) {
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                    Detalle de la Observación {{ estadoObservacionForm() === 'OBSERVADO' ? '*' : '(Opcional)' }}
                  </label>
                  <textarea 
                    [ngModel]="textoObservacionForm()"
                    (ngModelChange)="textoObservacionForm.set($event)"
                    [readonly]="soloLecturaModalObservacion()"
                    rows="3" 
                    placeholder="Detalla de forma obligatoria el motivo de la observación, aspectos académicos o requerimientos para el docente..."
                    class="w-full bg-card border border-border rounded-xl p-3 text-xs text-foreground outline-none focus:border-primary placeholder:text-muted-foreground"></textarea>
                  <span class="text-[10px] text-muted-foreground block mt-0.5">
                    Mínimo 5 caracteres para observaciones oficiales.
                  </span>
                </div>
              }

              <!-- Documento PDF de Respaldo -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                  Documento de Respaldo PDF (Opcional)
                </label>
                @if (!soloLecturaModalObservacion()) {
                  <div class="flex items-center gap-2">
                    <input 
                      type="file" 
                      accept="application/pdf"
                      (change)="onArchivoPdfChange($event)"
                      class="block w-full text-xs text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer" />
                  </div>
                }
                @if (nombreArchivoPdf()) {
                  <div class="mt-1.5 flex items-center justify-between p-2 rounded-lg bg-muted/60 border border-border text-[11px]">
                    <span class="flex items-center gap-1.5 truncate">
                      <i class="pi pi-file-pdf text-rose-600"></i>
                      <span class="font-mono">{{ nombreArchivoPdf() }}</span>
                    </span>
                    <button 
                      type="button" 
                      (click)="verAdjuntoValidacionActual()"
                      class="text-primary hover:underline font-bold shrink-0 ml-2 cursor-pointer">
                      Ver PDF
                    </button>
                  </div>
                } @else if (soloLecturaModalObservacion()) {
                  <span class="text-[11px] text-muted-foreground">Sin documento PDF adjunto.</span>
                }
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button 
                type="button" 
                (click)="cerrarModalObservacion()"
                [disabled]="guardandoObservacionRol()"
                class="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted font-bold text-xs text-foreground cursor-pointer transition-colors">
                {{ soloLecturaModalObservacion() ? 'Cerrar' : 'Cancelar' }}
              </button>
              @if (!soloLecturaModalObservacion()) {
                <button 
                  type="button" 
                  (click)="guardarObservacionRol()"
                  [disabled]="guardandoObservacionRol() || (estadoObservacionForm() === 'OBSERVADO' && textoObservacionForm().trim().length < 5)"
                  class="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs cursor-pointer transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-50">
                  @if (guardandoObservacionRol()) {
                    <i class="pi pi-spin pi-spinner text-xs"></i>
                    <span>Guardando...</span>
                  } @else {
                    <i class="pi pi-check text-xs"></i>
                    <span>Guardar Validación</span>
                  }
                </button>
              }
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: ASIGNACIÓN DE ACEFALÍA / CREACIÓN DE GRUPO / REASIGNAR       -->
      <!-- =================================================================== -->
      @if (modalAcefaliaVisible() && itemAcefaliaSeleccionado(); as item) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-lg w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border flex items-center justify-between">
              <div>
                <span class="text-[10px] font-black uppercase tracking-wider text-primary">Dirección de Carrera</span>
                <h3 class="text-base font-black text-foreground">
                  {{ modalModoAccion() === 'NUEVO_GRUPO' ? 'Crear Nuevo Grupo y Asignar Docente' : (modalModoAccion() === 'REASIGNAR' ? 'Reasignar Materia al Docente (Proyección)' : 'Asignar Docente a Materia Acéfala') }}
                </h3>
              </div>
              <button 
                type="button" 
                (click)="cerrarModalAcefalia()"
                class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer transition-colors">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <!-- Modal Body -->
            <div class="p-5 space-y-4 text-xs">
              @if (modalModoAccion() === 'REASIGNAR') {
                <!-- Resumen del Docente y Materia Origen -->
                <div class="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Docente:</span>
                    <strong class="text-foreground text-right">{{ item.docenteNombre }} (CI: {{ item.docenteCi }})</strong>
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Materia Origen (se cierra):</span>
                    <span class="font-bold text-amber-800 dark:text-amber-300 text-right">{{ item.materiaNombre }} ({{ item.materiaCodigo }} · {{ item.grupoCodigo }})</span>
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Evaluación que conserva:</span>
                    <span class="font-mono font-black text-primary">
                      {{ item.notaFinal100 !== null && item.notaFinal100 !== undefined ? (item.notaFinal100 | number:'1.1-1') + ' pts' : 'Sin nota' }} · {{ item.estadoFinal || item.estadoDefinitivo }}
                    </span>
                  </div>
                </div>

                <!-- Selector de Materia Destino con Buscador -->
                <div class="space-y-2">
                  <label class="block text-[11px] font-black uppercase text-foreground">
                    Nueva Materia Destino (Habilitada en Proyección) *
                  </label>
                  <div class="relative">
                    <i class="pi pi-search absolute left-3 top-2.5 text-muted-foreground text-xs"></i>
                    <input
                      type="text"
                      [ngModel]="busquedaMateriaDestino()"
                      (ngModelChange)="busquedaMateriaDestino.set($event)"
                      placeholder="Buscar por código, nombre de materia o semestre..."
                      class="w-full bg-muted/70 border border-border rounded-xl pl-8 pr-8 py-2 text-xs text-foreground outline-none focus:border-primary" />
                    @if (busquedaMateriaDestino()) {
                      <button
                        type="button"
                        (click)="busquedaMateriaDestino.set('')"
                        class="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground cursor-pointer">
                        <i class="pi pi-times text-xs"></i>
                      </button>
                    }
                  </div>
                  <div class="max-h-44 overflow-y-auto border border-border rounded-xl divide-y divide-border bg-card">
                    @if (materiasDestinoFiltradas().length === 0) {
                      <div class="p-3 text-center text-[11px] text-muted-foreground">
                        No se encontraron materias que coincidan con "{{ busquedaMateriaDestino() }}".
                      </div>
                    } @else {
                      @for (matOpt of materiasDestinoFiltradas(); track matOpt.materiaCodigo) {
                        <button
                          type="button"
                          (click)="onSeleccionarMateriaDestino(matOpt.materiaCodigo)"
                          [class]="formDestinoMateriaCodigo() === matOpt.materiaCodigo
                            ? 'bg-primary/10 border-l-4 border-l-primary text-foreground'
                            : 'hover:bg-muted/60 text-foreground'"
                          class="w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer">
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="px-1.5 py-0.2 rounded bg-primary/10 text-primary font-mono text-[10px] font-black">
                                {{ matOpt.materiaCodigo }}
                              </span>
                              @if (matOpt.acefala) {
                                <span class="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 text-[9px] font-black">
                                  ★ ACÉFALA
                                </span>
                              }
                              @if (matOpt.semestre) {
                                <span class="text-[10px] font-bold text-muted-foreground">Sem. {{ matOpt.semestre }}</span>
                              }
                            </div>
                            <div class="text-xs font-bold truncate mt-0.5">{{ matOpt.materiaNombre }}</div>
                          </div>
                          @if (formDestinoMateriaCodigo() === matOpt.materiaCodigo) {
                            <i class="pi pi-check-circle text-primary text-sm shrink-0"></i>
                          }
                        </button>
                      }
                    }
                  </div>
                </div>
              } @else {
                <div class="bg-muted/40 border border-border rounded-xl p-3.5 space-y-1">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Materia:</span>
                    <strong class="text-foreground">{{ item.materiaNombre }} ({{ item.materiaCodigo }})</strong>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Sede / Carrera:</span>
                    <span class="text-muted-foreground">{{ item.sedeCodigo }} · {{ item.carreraNombre || item.carreraCodigo }}</span>
                  </div>
                </div>
              }

              <!-- Configuración de Grupo -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                    Tipo de Grupo *
                  </label>
                  <select 
                    [ngModel]="formTipoGrupo()"
                    (ngModelChange)="onCambiarTipoGrupo($event)"
                    class="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary">
                    <option value="TA">TA - Teórico Aula</option>
                    <option value="PA">PA - Práctico Aula</option>
                    <option value="PS">PS - Práctico Simulación</option>
                    <option value="PC">PC - Práctico Clínico</option>
                    <option value="PL">PL - Práctico Laboratorio</option>
                  </select>
                </div>

                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                    Código de Grupo *
                  </label>
                  <input 
                    type="text" 
                    [ngModel]="formCodigoGrupo()"
                    (ngModelChange)="onCodigoGrupoInput($event)"
                    (blur)="normalizarCodigoGrupo()"
                    [placeholder]="'Ej. ' + formTipoGrupo() + '-01, ' + formTipoGrupo() + '-02...'"
                    [class]="(!codigoGrupoValido() || !!grupoDuplicadoInfo()) ? 'border-rose-500 focus:border-rose-500' : 'border-border focus:border-primary'"
                    class="w-full bg-card border rounded-xl px-3 py-2 text-xs font-mono font-bold uppercase text-foreground outline-none" />
                  @if (!codigoGrupoValido()) {
                    <span class="text-[10px] font-bold text-rose-600 block mt-1 flex items-center gap-1">
                      <i class="pi pi-exclamation-circle text-[10px]"></i>
                      Formato requerido: {{ formTipoGrupo() }}-01, {{ formTipoGrupo() }}-02...
                    </span>
                  } @else if (grupoDuplicadoInfo()) {
                    <span class="text-[10px] font-bold text-rose-600 block mt-1 flex items-start gap-1">
                      <i class="pi pi-exclamation-triangle text-[10px] mt-0.5 shrink-0"></i>
                      <span>El grupo <strong>{{ formCodigoGrupo() }}</strong> ya existe en esta materia (Docente: {{ grupoDuplicadoInfo()?.docenteNombre }}). Elegí otro código.</span>
                    </span>
                  } @else {
                    <span class="text-[10px] text-emerald-600 font-semibold block mt-1">
                      Nomenclatura válida ({{ formTipoGrupo() }}-0X)
                    </span>
                  }
                </div>
              </div>

              @if (modalModoAccion() === 'NUEVO_GRUPO') {
                <label class="flex items-center gap-2.5 p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 cursor-pointer select-none">
                  <input 
                    type="checkbox" 
                    [ngModel]="formCrearSinDocente()"
                    (ngModelChange)="formCrearSinDocente.set($event)"
                    class="w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer" />
                  <div>
                    <span class="font-black text-foreground block text-xs">Crear como Grupo Acéfalo (sin docente asignado)</span>
                    <span class="text-[10px] text-muted-foreground block">
                      Útil para proyectar nuevos paralelos teóricos o prácticos que aún requieren asignación de docente.
                    </span>
                  </div>
                </label>
              }

              @if (modalModoAccion() !== 'REASIGNAR' && !formCrearSinDocente()) {
                <!-- Búsqueda / Autocompletado de Docente -->
                <div class="space-y-1.5">
                  <label class="block text-[11px] font-black uppercase text-foreground flex items-center justify-between">
                    <span>Buscar Docente en Sistema</span>
                    <span class="text-[9px] font-normal text-muted-foreground">Por Cédula o Nombre</span>
                  </label>
                  <div class="relative">
                    <i class="pi pi-search absolute left-3 top-2.5 text-muted-foreground text-xs"></i>
                    <input 
                      type="text" 
                      [ngModel]="busquedaDocenteModal()"
                      (input)="onBuscarDocenteModal($any($event.target).value)"
                      placeholder="Escribí C.I. (ej. 6522053) o Nombre (ej. Ariel)..."
                      class="w-full pl-8 pr-8 py-2 bg-muted/60 border border-border rounded-xl text-xs font-bold text-foreground outline-none focus:border-primary" />
                    @if (cargandoDocentesSugeridos()) {
                      <i class="pi pi-spin pi-spinner absolute right-3 top-2.5 text-primary text-xs"></i>
                    }
                  </div>

                  <!-- Lista de Sugerencias desplegable -->
                  @if (docentesSugeridos().length > 0) {
                    <div class="max-h-40 overflow-y-auto bg-card border border-border rounded-xl shadow-lg divide-y divide-border mt-1">
                      @for (doc of docentesSugeridos(); track doc.ci) {
                        <button 
                          type="button"
                          (click)="seleccionarDocenteSugerido(doc)"
                          class="w-full text-left px-3 py-2 hover:bg-primary/10 flex items-center justify-between text-xs cursor-pointer transition-colors">
                          <span class="font-bold text-foreground">{{ doc.nombreCompleto }}</span>
                          <span class="font-mono text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">CI: {{ doc.ci }}</span>
                        </button>
                      }
                    </div>
                  }
                </div>

                <!-- Docente C.I. y Nombre -->
                <div class="space-y-3 pt-2 border-t border-border/60">
                  <div>
                    <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                      Cédula de Identidad (C.I.) del Docente *
                    </label>
                    <input 
                      type="text" 
                      [ngModel]="formDocenteCi()"
                      (ngModelChange)="onCiInput($event)"
                      placeholder="Ej. 4839201"
                      class="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-foreground outline-none focus:border-primary" />
                  </div>

                  <div>
                    <label class="block text-[11px] font-black uppercase text-foreground mb-1">
                      Nombre Completo del Docente *
                    </label>
                    <input 
                      type="text" 
                      [ngModel]="formDocenteNombre()"
                      (ngModelChange)="formDocenteNombre.set($event)"
                      placeholder="Ej. DR. CARLOS MENDOZA FLORES"
                      class="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-primary uppercase" />
                  </div>
                </div>
              }
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button 
                type="button" 
                (click)="cerrarModalAcefalia()"
                [disabled]="guardandoAsignacionAcefalia()"
                class="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted font-bold text-xs text-foreground cursor-pointer transition-colors">
                Cancelar
              </button>
              <button 
                type="button" 
                (click)="guardarAsignacionAcefalia()"
                [disabled]="guardandoAsignacionAcefalia() || (!formCrearSinDocente() && (!formDocenteCi().trim() || !formDocenteNombre().trim())) || !codigoGrupoValido() || !!grupoDuplicadoInfo() || (modalModoAccion() === 'REASIGNAR' && !formDestinoMateriaCodigo())"
                class="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs cursor-pointer transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-50">
                @if (guardandoAsignacionAcefalia()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                  <span>Guardando...</span>
                } @else {
                  <i class="pi pi-check text-xs"></i>
                  <span>{{ formCrearSinDocente() ? 'Crear Grupo Acéfalo' : 'Confirmar Asignación' }}</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: CONFIRMACIÓN DE CIERRE / REAPERTURA DE PERÍODO                -->
      <!-- =================================================================== -->
      @if (modalCierrePeriodo()) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="p-5 text-center space-y-3">
              <div class="w-12 h-12 rounded-full mx-auto flex items-center justify-center"
                   [class]="periodoEvaluacionAbierto() ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300' : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300'">
                <i [class]="periodoEvaluacionAbierto() ? 'pi pi-lock text-xl' : 'pi pi-lock-open text-xl'"></i>
              </div>

              <h3 class="text-base font-black text-foreground">
                {{ periodoEvaluacionAbierto() ? '¿Cerrar Período de Evaluación Docente?' : '¿Reabrir Período de Evaluación Docente?' }}
              </h3>

              <p class="text-xs text-muted-foreground leading-relaxed">
                @if (periodoEvaluacionAbierto()) {
                  Al cerrar el período institucional, ningún Director de Carrera ni estudiante podrá registrar nuevas evaluaciones ni habilitar ventanas de semestres en el sistema.
                } @else {
                  Al reabrir el período, se restablecerá el acceso a directores y estudiantes para completar evaluaciones pendientes.
                }
              </p>
            </div>

            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button 
                type="button" 
                (click)="modalCierrePeriodo.set(false)"
                [disabled]="conmutandoPeriodo()"
                class="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted font-bold text-xs text-foreground cursor-pointer">
                Cancelar
              </button>
              <button 
                type="button" 
                (click)="conmutarPeriodoEvaluacion()"
                [disabled]="conmutandoPeriodo()"
                [class]="periodoEvaluacionAbierto() ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white'"
                class="px-4 py-2 rounded-xl font-black text-xs cursor-pointer shadow-xs flex items-center gap-1.5 disabled:opacity-50">
                @if (conmutandoPeriodo()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                  <span>Procesando...</span>
                } @else {
                  <i class="pi pi-check text-xs"></i>
                  <span>{{ periodoEvaluacionAbierto() ? 'Sí, Cerrar Período' : 'Sí, Reabrir Período' }}</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Toast Notificación -->
      @if (toastMessage()) {
        <div class="fixed bottom-6 right-6 bg-foreground text-background px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 z-[20000] animate-bounce">
          <i class="pi pi-check-circle text-emerald-400 text-lg"></i>
          <span class="text-xs font-bold">{{ toastMessage() }}</span>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: CONFIRMAR VALIDACIÓN MASIVA DE CARRERA                       -->
      <!-- =================================================================== -->
      @if (modalValidarCarreraVisible() && rolValidarCarreraPendiente(); as rolPendiente) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
               [class]="materiasAlteradasValidarCarrera().length > 0 ? 'max-w-2xl' : 'max-w-md'">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border flex items-center justify-between">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <i class="pi pi-check-square text-emerald-600 text-base"></i>
                </div>
                <div>
                  <span class="text-[10px] font-black uppercase tracking-wider text-emerald-600">Confirmar Validación Masiva</span>
                  <h3 class="text-sm font-black text-foreground">Validar Toda la Carrera</h3>
                </div>
              </div>
              <button
                type="button"
                (click)="cerrarModalValidarCarrera()"
                [disabled]="validandoCarrera()"
                class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer transition-colors">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <!-- Modal Body -->
            <div class="p-5 space-y-3 text-xs">
              <p class="text-muted-foreground leading-relaxed">
                ¿Confirmás marcar como <strong class="text-emerald-600">VALIDADO</strong> todas las asignaturas pendientes de esta carrera? Las materias que ya estén marcadas como <strong>OBSERVADO</strong> se mantendrán intactas.
              </p>

              <div class="bg-muted/40 border border-border rounded-xl p-3.5 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Carrera:</span>
                  <strong class="text-foreground text-right">{{ carreraValidarNombre() }}</strong>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Nivel / Rol:</span>
                  <span class="font-bold text-primary">
                    {{ rolPendiente === 'DIRECTOR_CARRERA' ? 'Director de Carrera' : (rolPendiente === 'DIRECTOR_ACADEMICO' ? 'Dirección Académica' : 'Vicerrectorado Institucional') }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Pendientes a validar:</span>
                  <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black">
                    {{ cantidadValidarCarreraPendiente() }} {{ cantidadValidarCarreraPendiente() === 1 ? 'asignatura' : 'asignaturas' }}
                  </span>
                </div>
              </div>

              @if (rolPendiente === 'VICERRECTOR_INSTITUCIONAL' && materiasAlteradasValidarCarrera().length > 0) {
                <div class="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 space-y-2">
                  <div class="flex items-start gap-2">
                    <i class="pi pi-exclamation-triangle text-amber-600 text-sm mt-0.5 shrink-0"></i>
                    <div>
                      <p class="font-black text-amber-800 dark:text-amber-300 text-xs">
                        Las siguientes materias/grupos NO RATIFICADOS y HABILITADOS pasarán a estado ACÉFALA ({{ materiasAlteradasValidarCarrera().length }}):
                      </p>
                      <p class="text-[11px] text-amber-700/90 dark:text-amber-400/90 mt-0.5">
                        Al validar por Vicerrectorado Institucional se desvinculará al docente actual y quedarán disponibles como acéfalas conservando su habilitación.
                      </p>
                    </div>
                  </div>
                  <div class="max-h-48 overflow-y-auto rounded-lg border border-amber-500/20 bg-background/80 divide-y divide-border">
                    @for (m of materiasAlteradasValidarCarrera(); track m.materiaCodigo + '_' + (m.grupoCodigo || '')) {
                      <div class="px-3 py-2 flex items-center justify-between gap-3 text-[11px]">
                        <div class="min-w-0">
                          <div class="flex items-center gap-1.5">
                            <span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono font-bold text-[10px]">{{ m.materiaCodigo }}</span>
                            @if (m.grupoCodigo && m.grupoCodigo !== 'SIN_GRUPO') {
                              <span class="text-[10px] font-bold text-muted-foreground">G: {{ m.grupoCodigo }}</span>
                            }
                            <span class="font-bold text-foreground truncate">{{ m.materiaNombre }}</span>
                          </div>
                          <div class="text-[10px] text-muted-foreground mt-0.5 truncate">
                            Docente actual: {{ m.docenteNombre }} ({{ m.notaFinal100 | number:'1.1-1' }} pts)
                          </div>
                        </div>
                        <span class="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-black text-[9px] shrink-0">
                          &rarr; ACÉFALA
                        </span>
                      </div>
                    }
                  </div>
                </div>
              }
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button
                type="button"
                (click)="cerrarModalValidarCarrera()"
                [disabled]="validandoCarrera()"
                class="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold text-xs cursor-pointer transition-colors">
                Cancelar
              </button>
              <button
                type="button"
                (click)="ejecutarValidarTodaLaCarrera()"
                [disabled]="validandoCarrera()"
                class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50">
                @if (validandoCarrera()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                  <span>Validando...</span>
                } @else {
                  <i class="pi pi-check text-xs"></i>
                  <span>Confirmar Validación</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: CONFIRMAR CIERRE DE PERÍODO Y GENERACIÓN DE VERSIÓN (v1, v2) -->
      <!-- =================================================================== -->
      @if (modalCerrarPeriodoVisible()) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="p-5 border-b border-border flex items-center justify-between">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <i class="pi pi-lock text-rose-600 text-base"></i>
                </div>
                <div>
                  <span class="text-[10px] font-black uppercase tracking-wider text-rose-600">Cierre de Período</span>
                  <h3 class="text-sm font-black text-foreground">Cerrar Ventanas y Generar Versión</h3>
                </div>
              </div>
              <button type="button" (click)="cerrarModalCerrarPeriodoCorte()" [disabled]="cerrandoPeriodoCorte()" class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>
            <div class="p-5 space-y-3 text-xs text-muted-foreground leading-relaxed">
              <p>Al confirmar esta acción se realizará lo siguiente para la sede <strong class="text-foreground">{{ filtroSedeCodigo }}</strong>{{ filtroCarreraCodigo ? ' (Carrera ' + filtroCarreraCodigo + ')' : ' (todas las carreras)' }}:</p>
              <ul class="list-disc pl-4 space-y-1">
                <li>Se <strong>deshabilitarán</strong> las ventanas de validación de <strong>Director de Carrera</strong> y <strong>Dirección Académica</strong>.</li>
                <li>Si es el primer corte de una carrera, se generará la <strong>v1</strong> con todas sus materias y grupos.</li>
                <li>Si ya existe versión previa, solo se generará <strong>v2+</strong> en las carreras que tuvieron cambios desde el último corte.</li>
              </ul>
            </div>
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button type="button" (click)="cerrarModalCerrarPeriodoCorte()" [disabled]="cerrandoPeriodoCorte()" class="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold text-xs cursor-pointer">
                Cancelar
              </button>
              <button type="button" (click)="ejecutarCerrarPeriodoYGenerarCorte()" [disabled]="cerrandoPeriodoCorte()" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                @if (cerrandoPeriodoCorte()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                  <span>Generando corte...</span>
                } @else {
                  <i class="pi pi-check text-xs"></i>
                  <span>Confirmar Cierre y Generar</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: HISTORIAL DE VERSIONES / CORTES DE PERÍODO                   -->
      <!-- =================================================================== -->
      @if (modalHistorialCortesVisible()) {
        <div class="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-5 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div class="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-3 bg-muted/20 shrink-0">
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-600">
                  <i class="pi pi-history text-lg"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Reportes de Versión por Cierre de Período</h3>
                  <p class="text-[11px] text-muted-foreground">Historial de cortes v1, v2... por carrera con trazabilidad de cambios ({{ filtroSedeCodigo }})</p>
                </div>
              </div>
              <button type="button" (click)="cerrarModalHistorialCortes()" class="text-muted-foreground hover:text-foreground p-2 rounded-lg hover:bg-muted cursor-pointer">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <div class="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
              <!-- Lista lateral de versiones -->
              <div class="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-border overflow-y-auto p-3 space-y-2 max-h-60 lg:max-h-none bg-muted/10">
                @if (cargandoCortes()) {
                  <div class="p-6 text-center text-xs text-muted-foreground">
                    <i class="pi pi-spin pi-spinner mr-1"></i> Cargando versiones...
                  </div>
                } @else if (listaCortes().length === 0) {
                  <div class="p-6 text-center text-xs text-muted-foreground">
                    No existen cortes generados aún para esta selección.
                  </div>
                } @else {
                  @for (c of listaCortes(); track c.id) {
                    <div
                      role="button"
                      tabindex="0"
                      (click)="seleccionarCorteDetalle(c.id)"
                      (keydown.enter)="seleccionarCorteDetalle(c.id)"
                      [class]="corteSeleccionado()?.resumen?.id === c.id ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/40'"
                      class="w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-black text-xs text-foreground truncate">{{ c.carreraCodigo }}</span>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            (click)="$event.stopPropagation(); descargarCorteExcelPorResumen(c)"
                            title="Descargar reporte de esta versión en Excel (.xlsx)"
                            class="px-1.5 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-500/30 text-[10px] font-black inline-flex items-center gap-1 transition-colors cursor-pointer">
                            <i class="pi pi-file-excel text-[10px]"></i>
                            <span>XLS</span>
                          </button>
                          <button
                            type="button"
                            (click)="$event.stopPropagation(); descargarCortePdfPorResumen(c)"
                            title="Descargar reporte de esta versión en PDF"
                            class="px-1.5 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-500/30 text-[10px] font-black inline-flex items-center gap-1 transition-colors cursor-pointer">
                            <i class="pi pi-file-pdf text-[10px]"></i>
                            <span>PDF</span>
                          </button>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-black"
                                [class]="c.versionNumero === 1 ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'">
                            v{{ c.versionNumero }}
                          </span>
                        </div>
                      </div>
                      <div class="text-[11px] text-muted-foreground flex items-center justify-between">
                        <span>{{ c.versionNumero === 1 ? 'Línea base (' + c.totalMaterias + ' mat.)' : c.materiasModificadas + ' cambio(s) / ' + c.totalMaterias + ' mat.' }}</span>
                        <span class="font-mono text-[10px]">{{ c.fechaCorte | date:'dd/MM HH:mm' }}</span>
                      </div>
                    </div>
                  }
                }
              </div>

              <!-- Detalle de versión seleccionada -->
              <div class="lg:col-span-8 overflow-y-auto p-4 space-y-3">
                @if (cargandoDetalleCorte()) {
                  <div class="p-10 text-center text-xs text-muted-foreground">
                    <i class="pi pi-spin pi-spinner text-xl mb-2 block text-primary"></i>
                    Cargando detalle de la versión...
                  </div>
                } @else if (corteSeleccionado()) {
                  @if (corteSeleccionado(); as det) {
                  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div>
                      <h4 class="text-sm font-black text-foreground">
                        {{ det.resumen.carreraCodigo }} — Versión v{{ det.resumen.versionNumero }}
                      </h4>
                      <p class="text-[11px] text-muted-foreground">
                        Generado por {{ det.resumen.generadoPor || 'Sistema' }} el {{ det.resumen.fechaCorte | date:'dd/MM/yyyy HH:mm' }}
                      </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      @if (det.resumen.versionNumero > 1) {
                        <button
                          type="button"
                          (click)="filtroSoloCambiosCorte.set(!filtroSoloCambiosCorte())"
                          [class]="filtroSoloCambiosCorte() ? 'bg-amber-600 text-white border-amber-700' : 'bg-muted text-foreground border-border'"
                          class="px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer">
                          {{ filtroSoloCambiosCorte() ? 'Viendo: Solo Cambios (' + det.resumen.materiasModificadas + ')' : 'Viendo: Todas (' + det.resumen.totalMaterias + ')' }}
                        </button>
                      }
                      <button
                        type="button"
                        (click)="descargarCorteSeleccionadoExcel()"
                        class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                        <i class="pi pi-file-excel text-xs"></i>
                        <span>Descargar XLS</span>
                      </button>
                      <button
                        type="button"
                        (click)="descargarCorteSeleccionadoPdf()"
                        class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                        <i class="pi pi-file-pdf text-xs"></i>
                        <span>Descargar PDF</span>
                      </button>
                    </div>
                  </div>

                  <div class="overflow-x-auto rounded-xl border border-border">
                    <table class="w-full text-xs">
                      <thead class="bg-muted text-[10px] font-black uppercase text-muted-foreground border-b border-border">
                        <tr>
                          <th class="p-2.5 text-left">Materia / Grupo</th>
                          <th class="p-2.5 text-left">Docente</th>
                          <th class="p-2.5 text-center">Estado</th>
                          <th class="p-2.5 text-center">Nota</th>
                          <th class="p-2.5 text-left">Cambios vs Anterior</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border">
                        @for (it of itemsCorteFiltrados(); track it.materiaCodigo + '_' + (it.grupoCodigo || '')) {
                          <tr [class]="it.cambiado ? 'bg-amber-500/10' : 'hover:bg-muted/20'">
                            <td class="p-2.5">
                              <div class="flex items-center gap-1.5">
                                <span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono font-bold text-[10px]">{{ it.materiaCodigo }}</span>
                                <span class="text-[10px] font-bold text-muted-foreground">{{ it.grupoCodigo }}</span>
                                @if (!it.materiaHabilitada) {
                                  <span class="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[9px] font-bold">Deshabilitada</span>
                                }
                              </div>
                              <div class="font-bold text-foreground mt-0.5">{{ it.materiaNombre }}</div>
                            </td>
                            <td class="p-2.5 text-[11px]">
                              <div class="font-bold text-foreground">{{ it.docenteNombre || 'SIN DOCENTE ASIGNADO' }}</div>
                              @if (it.docenteCi) {
                                <div class="text-[10px] text-muted-foreground font-mono">CI: {{ it.docenteCi }}</div>
                              }
                            </td>
                            <td class="p-2.5 text-center">
                              <span class="px-2 py-0.5 rounded-full text-[10px] font-black"
                                    [class]="it.acefala ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' : (it.estadoDefinitivo === 'RATIFICADO' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-foreground')">
                                {{ it.estadoDefinitivo }}
                              </span>
                            </td>
                            <td class="p-2.5 text-center font-mono font-bold">
                              {{ it.notaFinal | number:'1.1-1' }}
                            </td>
                            <td class="p-2.5 text-[11px]">
                              @if (it.cambiado) {
                                <span class="font-bold text-amber-800 dark:text-amber-300">{{ it.detalleCambio }}</span>
                              } @else {
                                <span class="text-muted-foreground text-[10px]">{{ it.tipoCambio === 'LINEA_BASE' ? 'Línea base v1' : 'Sin cambios' }}</span>
                              }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                  }
                } @else {
                  <div class="p-10 text-center text-xs text-muted-foreground">
                    Seleccioná una versión de la lista para ver su detalle.
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- =================================================================== -->
      <!-- MODAL: CONFIRMAR ELIMINACIÓN DE GRUPO / REVERSIÓN DE REASIGNACIÓN   -->
      <!-- =================================================================== -->
      @if (modalEliminarAsignacionVisible() && itemEliminarAsignacion(); as item) {
        <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in">
          <div class="bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border flex items-center justify-between">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <i class="pi pi-exclamation-triangle text-rose-600 text-base"></i>
                </div>
                <div>
                  <span class="text-[10px] font-black uppercase tracking-wider text-rose-600">Confirmar Acción</span>
                  <h3 class="text-sm font-black text-foreground">
                    {{ item.estadoDefinitivo === 'REASIGNADO' ? 'Revertir Reasignación de Grupo' : 'Eliminar Grupo Asignado' }}
                  </h3>
                </div>
              </div>
              <button 
                type="button" 
                (click)="cerrarModalEliminarAsignacion()"
                [disabled]="eliminandoAsignacion()"
                class="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted cursor-pointer transition-colors">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <!-- Modal Body -->
            <div class="p-5 space-y-3 text-xs">
              <p class="text-muted-foreground leading-relaxed">
                @if (item.estadoDefinitivo === 'REASIGNADO') {
                  ¿Seguro que deseas quitar la reasignación de este grupo? La asignatura volverá automáticamente al docente evaluado original con sus calificaciones previas.
                } @else {
                  ¿Seguro que deseas eliminar este grupo creado manualmente por Dirección de Carrera? Esta acción quitará la asignación de la lista actual.
                }
              </p>

              <div class="bg-muted/40 border border-border rounded-xl p-3.5 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Asignatura:</span>
                  <strong class="text-foreground text-right">{{ item.materiaNombre }} ({{ item.materiaCodigo }})</strong>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Grupo:</span>
                  <span class="font-mono font-bold text-primary">{{ item.grupoCodigo }}</span>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-extrabold uppercase text-muted-foreground">Docente actual:</span>
                  <span class="font-bold text-foreground text-right">{{ item.docenteNombre }}</span>
                </div>
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2">
              <button 
                type="button" 
                (click)="cerrarModalEliminarAsignacion()"
                [disabled]="eliminandoAsignacion()"
                class="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted font-bold text-xs text-foreground cursor-pointer transition-colors">
                Cancelar
              </button>
              <button 
                type="button" 
                (click)="ejecutarEliminarAsignacionDirector()"
                [disabled]="eliminandoAsignacion()"
                class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-50">
                @if (eliminandoAsignacion()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i>
                  <span>Procesando...</span>
                } @else {
                  <i class="pi pi-trash text-xs"></i>
                  <span>{{ item.estadoDefinitivo === 'REASIGNADO' ? 'Sí, Revertir' : 'Sí, Quitar Grupo' }}</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

    </div>
  `
})
export class EvaluacionDocenteComponent implements OnInit, OnDestroy {
  public readonly storage = inject(EvaluacionesStorageService);
  private readonly gateway = inject(UnitepcGatewayService);
  private readonly evaluacionService = inject(EvaluacionDocenteService);
  public readonly auth = inject(AuthService);

  public vistaActiva = signal<'evaluaciones' | 'semestres' | 'estudiantes' | 'instrumentos' | 'ratificaciones' | 'cumplimiento' | 'firmantes'>('evaluaciones');

  // Configuración de Firmantes Oficiales
  public firmantesConfiguracion = signal<FirmanteConfiguracion[]>([]);
  public cargandoFirmantes = signal<boolean>(false);
  public guardandoFirmanteId = signal<number | null>(null);

  // Estado de Período y Cierre Centralizado
  public periodoEvaluacionAbierto = signal<boolean>(true);
  public conmutandoPeriodo = signal<boolean>(false);
  public modalCierrePeriodo = signal<boolean>(false);

  // Ratificaciones por Materia & Gobernanza
  public ratificaciones = signal<DocenteRatificacionMateria[]>([]);
  public cargandoRatificaciones = signal<boolean>(false);
  public filtroRatificacionEstado = signal<string>('TODOS');
  public filtroObservaciones = signal<string>('TODOS');
  public filtroSobrecarga = signal<boolean>(false);
  public filtroCobertura = signal<'TODAS' | 'ASIGNADAS' | 'ACEFALAS'>('TODAS');
  public busquedaRatificacion = signal<string>('');
  public ratificacionParaModificar = signal<DocenteRatificacionMateria | null>(null);
  public nuevoEstadoRatificacion = signal<'RATIFICADO' | 'NO_RATIFICADO'>('RATIFICADO');
  public motivoModificacionRatificacion = '';
  public guardandoRatificacion = signal<boolean>(false);

  // Gobernanza de ventanas de validación
  public ventanasValidacion = signal<ConfiguracionVentanasValidacion | null>(null);
  public guardandoVentanas = signal<boolean>(false);

  // Modal Observación Multinivel
  public modalObservacionVisible = signal<boolean>(false);
  public pendienteDeshabilitarProyeccion = signal<DocenteRatificacionMateria | null>(null);
  public itemObservacionSeleccionado = signal<DocenteRatificacionMateria | null>(null);
  public rolObservacionSeleccionado = signal<'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL'>('DIRECTOR_CARRERA');
  public validacionRolActual = signal<ValidacionRol | null>(null);
  public estadoObservacionForm = signal<'VALIDADO' | 'OBSERVADO'>('OBSERVADO');
  public textoObservacionForm = signal<string>('');
  public archivoPdfSeleccionado: File | null = null;
  public nombreArchivoPdf = signal<string>('');
  public urlArchivoPdf = signal<string>('');
  public guardandoObservacionRol = signal<boolean>(false);
  public validandoCarrera = signal<boolean>(false);

  // Vista Plan Curricular & Tabla Configurable en Ratificaciones
  public modoVistaRatificaciones = signal<'tabla' | 'curricular'>('tabla');
  public filtroPlanCurricularRat = signal<string>('TODOS');
  public filtroTipoMateriaRat = signal<string>('TODOS');
  public mostrarConfigColumnas = signal<boolean>(false);
  public columnasRatificacion = signal<Record<string, boolean>>({
    docente: true,
    sedeCarrera: true,
    planCurricular: true,
    asignatura: true,
    tipoMateria: true,
    notaDirector: true,
    notaEstudiantes: true,
    notaFinal: true,
    estado: true,
    observaciones: true,
    acciones: true
  });

  // Modal Asignar Acefalía / Crear Grupo / Reasignar
  public modalAcefaliaVisible = signal<boolean>(false);
  public itemAcefaliaSeleccionado = signal<DocenteRatificacionMateria | null>(null);
  public modalModoAccion = signal<'ACEFALIA' | 'NUEVO_GRUPO' | 'REASIGNAR'>('ACEFALIA');
  public formTipoGrupo = signal<string>('TA');
  public formCodigoGrupo = signal<string>('TA-01');
  public formDestinoMateriaCodigo = signal<string>('');
  public busquedaMateriaDestino = signal<string>('');
  public formEsGrupoNuevo = signal<boolean>(false);
  public formCrearSinDocente = signal<boolean>(false);
  public formDocenteCi = signal<string>('');
  public formDocenteNombre = signal<string>('');
  public guardandoAsignacionAcefalia = signal<boolean>(false);
  public busquedaDocenteModal = signal<string>('');
  public docentesSugeridos = signal<DocenteBusqueda[]>([]);
  public cargandoDocentesSugeridos = signal<boolean>(false);
  private _buscarDocentesDebounce: any = null;

  // Cumplimiento Institucional
  public cumplimientos = signal<CumplimientoEvaluacion[]>([]);
  public cargandoCumplimientos = signal<boolean>(false);
  public busquedaCumplimiento = signal<string>('');

  // Modal Confirmación Validar Toda la Carrera
  public modalValidarCarreraVisible = signal<boolean>(false);
  public rolValidarCarreraPendiente = signal<'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL' | null>(null);
  public cantidadValidarCarreraPendiente = signal<number>(0);
  public carreraValidarNombre = signal<string>('');
  public materiasAlteradasValidarCarrera = signal<DocenteRatificacionMateria[]>([]);

  // Cortes / Versiones de Cierre de Período
  public modalCerrarPeriodoVisible = signal<boolean>(false);
  public cerrandoPeriodoCorte = signal<boolean>(false);
  public modalHistorialCortesVisible = signal<boolean>(false);
  public cargandoCortes = signal<boolean>(false);
  public listaCortes = signal<CorteVersionResumen[]>([]);
  public corteSeleccionado = signal<CorteVersionDetalle | null>(null);
  public cargandoDetalleCorte = signal<boolean>(false);
  public filtroSoloCambiosCorte = signal<boolean>(true);
  public itemsCorteFiltrados = computed<CorteVersionItem[]>(() => {
    const det = this.corteSeleccionado();
    if (!det) return [];
    if (det.resumen.versionNumero > 1 && this.filtroSoloCambiosCorte()) {
      return det.items.filter(i => i.cambiado);
    }
    return det.items;
  });

  // Modal Confirmación Eliminar Grupo / Revertir Reasignación
  public modalEliminarAsignacionVisible = signal<boolean>(false);
  public itemEliminarAsignacion = signal<DocenteRatificacionMateria | null>(null);
  public eliminandoAsignacion = signal<boolean>(false);

  // Habilitación por Semestres (Ventanas de 90 min)
  public semestresEstado = signal<SemestreHabilitacionEstado[]>([]);
  public cargandoSemestres = signal(false);
  public semestresSeleccionados = signal<Set<number>>(new Set());
  public guardandoHabilitacion = signal(false);
  private _semestresTimerInterval: any = null;

  // Seguimiento de Estudiantes
  public estudiantesAvance = signal<EstudianteAvanceEvaluacion[]>([]);
  public cargandoEstudiantes = signal(false);
  public busquedaEstudiante = signal('');
  public filtroEstadoEstudiante = signal<'todos' | 'completados' | 'en_progreso' | 'pendientes'>('todos');
  public estudianteSeleccionado = signal<EstudianteAvanceEvaluacion | null>(null);

  // Filtros
  public sedes = signal<BranchOffice[]>([]);
  public carreras = signal<Career[]>([]);
  public filtroSedeCodigo = '';
  public filtroCarreraCodigo = '';
  public busquedaTexto = signal('');
  public filtroEstado = signal<'todos' | 'completados' | 'en_progreso' | 'pendientes'>('todos');

  // Estados de carga
  public cargandoSedes = signal(true);
  public cargandoCarreras = signal(false);
  public cargandoDocentes = signal(false);
  public guardandoEvaluacion = signal(false);
  public toastMessage = signal<string | null>(null);

  // Datos
  public instrumentoVigente = signal<EvaluacionInstrumento | null>(null);
  public instrumentos = signal<EvaluacionInstrumento[]>([]);
  public docentesTotales = signal<DocenteEvaluacionRow[]>([]);
  public docentesExpandidos = signal<Set<string>>(new Set());

  // Modal Aplicar
  public evaluandoDocente = signal<DocenteEvaluacionRow | null>(null);
  public evaluandoMateria = signal<MateriaDocenteItem | null>(null);
  public formFechaAplicacion = '';
  public formHoraAplicacion = '';
  public formObservaciones = '';
  public respuestasMap: Record<string, number> = {};

  // Modal Ver Ficha Oficial de Asignatura
  public fichaVisualizada = signal<EvaluacionDocenteRegistro | null>(null);
  public fichaOficial = signal<FichaOficialMateriaDocente | null>(null);
  public cargandoFichaOficial = signal<boolean>(false);
  public guardandoObsDirector = signal<boolean>(false);
  public guardandoObsTercero = signal<boolean>(false);
  public textoNuevaObsTercero = signal<string>('');
  public textoObsDirector = signal<string>('');
  public textoRetroalimentacionDirector = signal<string>('');

  // Modal Confirmar Restablecer
  public materiaParaRestablecer = signal<{ doc: DocenteEvaluacionRow, mat: MateriaDocenteItem } | null>(null);

  // Modal Ver Criterios
  public instrumentoParaVer = signal<EvaluacionInstrumento | null>(null);

  // Modal Crear / Editar Instrumento
  public modalCrearInstrumento = signal<boolean>(false);
  public modoEdicionInstrumento = signal<boolean>(false);
  public guardandoInstrumento = signal<boolean>(false);
  public mostrarPanelImportar = signal<boolean>(false);
  public textoImportarPreguntas = '';

  public formInstId: string | null = null;
  public formInstCodigo = '';
  public formInstTitulo = '';
  public formInstDescripcion = '';
  public formInstEscalaMin = 1;
  public formInstEscalaMax = 5;
  public formInstPonerEnVigencia = false;
  public formInstSecciones: FormSeccionItem[] = [];

  public totalCriteriosFormulario = computed(() => {
    return this.formInstSecciones.reduce((acc, s) => acc + (s.criterios ? s.criterios.length : 0), 0);
  });

  public esAdminOResponsable = computed(() => {
    const rol = this.auth.usuario()?.rol;
    return rol === 'ADMINISTRADOR_SISTEMA' || rol === 'RESPONSABLE_EVALUACIONES';
  });

  public esAdmin = computed(() => {
    return this.auth.usuario()?.rol === 'ADMINISTRADOR_SISTEMA';
  });

  public esTalentoHumano = computed(() => {
    return this.auth.usuario()?.rol === 'TALENTO_HUMANO';
  });

  public esVicerrectorInstitucionalUsuario = computed(() => {
    const u = this.auth.usuario();
    if (!u || u.rol !== 'VICERRECTOR') return false;
    const titulo = (u.tituloFirmaEvaluacionDocente || '').trim().toLowerCase();
    return titulo.includes('vicerrector');
  });

  public esAdminOVicerrector = computed(() => {
    const rol = this.auth.usuario()?.rol;
    return rol === 'ADMINISTRADOR_SISTEMA' || this.esVicerrectorInstitucionalUsuario();
  });

  public esDirectorCarrera = computed(() => {
    return this.auth.usuario()?.rol === 'DIRECTOR_CARRERA';
  });

  public puedeModificarRatificacion = computed(() => {
    const u = this.auth.usuario();
    if (!u) return false;
    return u.rol === 'TALENTO_HUMANO' || u.rol === 'ADMINISTRADOR_SISTEMA' || !!u.puedeModificarRatificacionDocente;
  });

  public soloLecturaModalObservacion = computed(() => !this.puedeEditarValidacion(this.rolObservacionSeleccionado()));

  public puedeAbrirModalValidacion(
    val: ValidacionRol | null | undefined,
    nivel: 'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL'
  ): boolean {
    if (this.puedeEditarValidacion(nivel)) return true;
    if (!val) return false;
    return (val.estado && val.estado !== 'PENDIENTE') || !!val.observacion || !!val.adjuntoPdfNombre;
  }

  public puedeEditarValidacion(nivel: 'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL'): boolean {
    const u = this.auth.usuario();
    if (!u) return false;
    const rol = u.rol;
    const ventanas = this.ventanasValidacion();

    if (nivel === 'DIRECTOR_CARRERA') {
      if (rol === 'ADMINISTRADOR_SISTEMA') return true;
      if (rol === 'DIRECTOR_CARRERA') {
        return ventanas ? ventanas.validacionDirectorCarreraHabilitada !== false : true;
      }
      return false;
    }

    if (nivel === 'DIRECTOR_ACADEMICO') {
      if (rol === 'ADMINISTRADOR_SISTEMA') return true;
      if ((rol === 'VICERRECTOR' && !this.esVicerrectorInstitucionalUsuario()) || (rol as string) === 'DIRECTOR_ACADEMICO') {
        return ventanas ? ventanas.validacionDirectorAcademicoHabilitada !== false : true;
      }
      return false;
    }

    if (nivel === 'VICERRECTOR_INSTITUCIONAL') {
      return rol === 'ADMINISTRADOR_SISTEMA' || this.esVicerrectorInstitucionalUsuario();
    }

    return false;
  }

  public ordenRatificaciones = signal<{ columna: 'docente' | 'sedeCarrera' | 'asignatura' | 'notaDirector' | 'notaEstudiantes' | 'notaFinal' | 'estado' | 'observaciones'; dir: 'asc' | 'desc' }[]>([]);

  public alternarOrdenColumna(columna: 'docente' | 'sedeCarrera' | 'asignatura' | 'notaDirector' | 'notaEstudiantes' | 'notaFinal' | 'estado' | 'observaciones'): void {
    this.ordenRatificaciones.update(actual => {
      const idx = actual.findIndex(item => item.columna === columna);
      if (idx === -1) {
        return [...actual, { columna, dir: 'asc' }];
      }
      const existente = actual[idx];
      if (existente.dir === 'asc') {
        const copia = [...actual];
        copia[idx] = { columna, dir: 'desc' };
        return copia;
      }
      // Si ya estaba en desc, se quita de la lista de prioridades
      return actual.filter(item => item.columna !== columna);
    });
  }

  public limpiarOrdenRatificaciones(): void {
    this.ordenRatificaciones.set([]);
  }

  public obtenerInfoOrden(columna: 'docente' | 'sedeCarrera' | 'asignatura' | 'notaDirector' | 'notaEstudiantes' | 'notaFinal' | 'estado' | 'observaciones'): { prioridad: number; dir: 'asc' | 'desc' } | null {
    const lista = this.ordenRatificaciones();
    const idx = lista.findIndex(item => item.columna === columna);
    if (idx === -1) return null;
    return { prioridad: idx + 1, dir: lista[idx].dir };
  }

  public nombreColumnaOrden(col: string): string {
    const mapa: Record<string, string> = {
      docente: 'Docente',
      sedeCarrera: 'Sede/Carrera',
      asignatura: 'Asignatura',
      notaDirector: 'Nota Dir.',
      notaEstudiantes: 'Nota Est.',
      notaFinal: 'Nota Final',
      estado: 'Estado',
      observaciones: 'Observaciones'
    };
    return mapa[col] || col;
  }

  public ratificacionesFiltradas = computed(() => {
    let lista = this.ratificaciones();

    // 1. Filtro Estado Ratificación
    const estado = this.filtroRatificacionEstado();
    if (estado === 'RATIFICADO') {
      lista = lista.filter(r => (r.estadoFinal || r.estadoDefinitivo) === 'RATIFICADO');
    } else if (estado === 'NO_RATIFICADO') {
      lista = lista.filter(r => (r.estadoFinal || r.estadoDefinitivo) === 'NO_RATIFICADO');
    } else if (estado === 'MODIFICADO') {
      lista = lista.filter(r => Boolean(r.modificadoManualmente || r.esModificadoManualmente));
    }

    // 2. Filtro Observaciones Multinivel
    const obs = this.filtroObservaciones();
    if (obs === 'SIN_OBSERVACIONES') {
      lista = lista.filter(r =>
        (!r.validacionDirectorCarrera || r.validacionDirectorCarrera.estado === 'VALIDADO') &&
        (!r.validacionDirectorAcademico || r.validacionDirectorAcademico.estado === 'VALIDADO') &&
        (!r.validacionVicerrectorado || r.validacionVicerrectorado.estado === 'VALIDADO')
      );
    } else if (obs === 'CON_OBSERVACIONES') {
      lista = lista.filter(r =>
        r.validacionDirectorCarrera?.estado === 'OBSERVADO' ||
        r.validacionDirectorAcademico?.estado === 'OBSERVADO' ||
        r.validacionVicerrectorado?.estado === 'OBSERVADO'
      );
    } else if (obs === 'OBSERVADO_DIRECTOR_CARRERA') {
      lista = lista.filter(r => r.validacionDirectorCarrera?.estado === 'OBSERVADO');
    } else if (obs === 'OBSERVADO_DIRECTOR_ACADEMICO') {
      lista = lista.filter(r => r.validacionDirectorAcademico?.estado === 'OBSERVADO');
    } else if (obs === 'OBSERVADO_VICERRECTORADO') {
      lista = lista.filter(r => r.validacionVicerrectorado?.estado === 'OBSERVADO');
    }

    // 3. Filtro Sobrecarga (>2 materias)
    if (this.filtroSobrecarga()) {
      lista = lista.filter(r => Boolean(r.tieneSobrecarga));
    }

    // 4. Filtro Cobertura (Asignadas vs Acéfalas)
    const cobertura = this.filtroCobertura();
    if (cobertura === 'ASIGNADAS') {
      lista = lista.filter(r => !r.acefala);
    } else if (cobertura === 'ACEFALAS') {
      lista = lista.filter(r => Boolean(r.acefala));
    }

    // 4.5 Filtro Plan Curricular y Tipo de Materia
    const planFiltro = this.filtroPlanCurricularRat();
    if (planFiltro && planFiltro !== 'TODOS') {
      lista = lista.filter(r => (r.planCurricular || '').toUpperCase() === planFiltro.toUpperCase());
    }
    const tipoMatFiltro = this.filtroTipoMateriaRat();
    if (tipoMatFiltro && tipoMatFiltro !== 'TODOS') {
      lista = lista.filter(r => (r.tipoMateria || '').toUpperCase() === tipoMatFiltro.toUpperCase());
    }

    // 5. Búsqueda
    const q = this.busquedaRatificacion().trim().toLowerCase();
    if (q) {
      lista = lista.filter(r => 
        (r.docenteNombre && r.docenteNombre.toLowerCase().includes(q)) ||
        (r.docenteCi && r.docenteCi.toLowerCase().includes(q)) ||
        (r.materiaNombre && r.materiaNombre.toLowerCase().includes(q)) ||
        (r.materiaCodigo && r.materiaCodigo.toLowerCase().includes(q)) ||
        (r.carreraNombre && r.carreraNombre.toLowerCase().includes(q)) ||
        (r.sedeCodigo && r.sedeCodigo.toLowerCase().includes(q)) ||
        (r.planCurricular && r.planCurricular.toLowerCase().includes(q))
      );
    }

    // 6. Ordenamiento multi-columna con prioridades
    const reglas = this.ordenRatificaciones();
    if (reglas.length > 0) {
      lista = [...lista].sort((a, b) => {
        for (const regla of reglas) {
          let cmp = 0;
          const factor = regla.dir === 'asc' ? 1 : -1;

          switch (regla.columna) {
            case 'docente': {
              const va = a.acefala ? 'ZZZZZ' : (a.docenteNombre || '');
              const vb = b.acefala ? 'ZZZZZ' : (b.docenteNombre || '');
              cmp = va.localeCompare(vb, 'es', { sensitivity: 'base' });
              break;
            }
            case 'sedeCarrera': {
              const va = `${a.sedeCodigo || ''} ${a.carreraNombre || a.carreraCodigo || ''}`;
              const vb = `${b.sedeCodigo || ''} ${b.carreraNombre || b.carreraCodigo || ''}`;
              cmp = va.localeCompare(vb, 'es', { sensitivity: 'base' });
              break;
            }
            case 'asignatura': {
              const va = `${a.materiaNombre || ''} ${a.grupoCodigo || ''}`;
              const vb = `${b.materiaNombre || ''} ${b.grupoCodigo || ''}`;
              cmp = va.localeCompare(vb, 'es', { sensitivity: 'base' });
              break;
            }
            case 'notaDirector': {
              const na = (!a.acefala && !a.esAsignacionDirector && a.notaDirector50 !== null && a.notaDirector50 !== undefined) ? Number(a.notaDirector50) : null;
              const nb = (!b.acefala && !b.esAsignacionDirector && b.notaDirector50 !== null && b.notaDirector50 !== undefined) ? Number(b.notaDirector50) : null;
              if (na === null && nb === null) cmp = 0;
              else if (na === null) return 1;
              else if (nb === null) return -1;
              else cmp = na - nb;
              break;
            }
            case 'notaEstudiantes': {
              const na = (!a.acefala && !a.esAsignacionDirector && a.notaEstudiantes50 !== null && a.notaEstudiantes50 !== undefined) ? Number(a.notaEstudiantes50) : null;
              const nb = (!b.acefala && !b.esAsignacionDirector && b.notaEstudiantes50 !== null && b.notaEstudiantes50 !== undefined) ? Number(b.notaEstudiantes50) : null;
              if (na === null && nb === null) cmp = 0;
              else if (na === null) return 1;
              else if (nb === null) return -1;
              else cmp = na - nb;
              break;
            }
            case 'notaFinal': {
              const na = (!a.acefala && !a.esAsignacionDirector && a.notaFinal100 !== null && a.notaFinal100 !== undefined) ? Number(a.notaFinal100) : null;
              const nb = (!b.acefala && !b.esAsignacionDirector && b.notaFinal100 !== null && b.notaFinal100 !== undefined) ? Number(b.notaFinal100) : null;
              if (na === null && nb === null) cmp = 0;
              else if (na === null) return 1;
              else if (nb === null) return -1;
              else cmp = na - nb;
              break;
            }
            case 'estado': {
              const ea = a.acefala ? 'PENDIENTE ASIGNACIÓN' : (a.estadoDefinitivo || a.estadoFinal || '');
              const eb = b.acefala ? 'PENDIENTE ASIGNACIÓN' : (b.estadoDefinitivo || b.estadoFinal || '');
              cmp = ea.localeCompare(eb, 'es', { sensitivity: 'base' });
              break;
            }
            case 'observaciones': {
              const scoreObs = (item: DocenteRatificacionMateria): number => {
                let s = 0;
                if (item.validacionDirectorCarrera?.estado === 'OBSERVADO') s += 100;
                if (item.validacionDirectorAcademico?.estado === 'OBSERVADO') s += 100;
                if (item.validacionVicerrectorado?.estado === 'OBSERVADO') s += 100;
                if (item.validacionDirectorCarrera?.estado === 'VALIDADO') s += 1;
                if (item.validacionDirectorAcademico?.estado === 'VALIDADO') s += 1;
                if (item.validacionVicerrectorado?.estado === 'VALIDADO') s += 1;
                return s;
              };
              cmp = scoreObs(a) - scoreObs(b);
              break;
            }
          }

          if (cmp !== 0) {
            return cmp * factor;
          }
        }
        return 0;
      });
    }

    return lista;
  });

  public planesCurricularesRatificacion = computed<string[]>(() => {
    const planes = new Set<string>();
    for (const r of this.ratificaciones()) {
      if (r.planCurricular && r.planCurricular.trim()) {
        planes.add(r.planCurricular.trim());
      }
    }
    return Array.from(planes).sort((a, b) => a.localeCompare(b, 'es'));
  });

  public ratificacionesPorSemestre = computed<{ semestre: number; label: string; items: DocenteRatificacionMateria[]; acefalasCount: number }[]>(() => {
    const mapa = new Map<number, DocenteRatificacionMateria[]>();
    for (const r of this.ratificacionesFiltradas()) {
      const sem = r.semestre && r.semestre > 0 ? r.semestre : 99;
      if (!mapa.has(sem)) mapa.set(sem, []);
      mapa.get(sem)!.push(r);
    }
    return Array.from(mapa.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sem, items]) => ({
        semestre: sem,
        label: sem === 99 ? 'Sin Semestre Definido' : `${sem}° Semestre`,
        items: [...items].sort((a, b) => (a.materiaNombre || '').localeCompare(b.materiaNombre || '', 'es')),
        acefalasCount: items.filter(i => Boolean(i.acefala)).length
      }));
  });

  public toggleColumnaRatificacion(col: string): void {
    this.columnasRatificacion.update(prev => ({
      ...prev,
      [col]: !prev[col]
    }));
  }

  public etiquetaTipoMateria(tipo?: string | null): string {
    if (tipo === 'TEORICO_PRACTICO') return 'Teórico-Práctico';
    if (tipo === 'PRACTICO') return 'Práctico';
    if (tipo === 'TEORICO') return 'Teórico';
    return '—';
  }

  public kpisRatificacion = computed(() => {
    const lista = this.ratificaciones();
    const total = lista.length;
    const asignadas = lista.filter(r => !r.acefala);
    const acefalas = lista.filter(r => Boolean(r.acefala)).length;
    const ratificados = asignadas.filter(r => (r.estadoFinal || r.estadoDefinitivo) === 'RATIFICADO').length;
    const noRatificados = asignadas.filter(r => (r.estadoFinal || r.estadoDefinitivo) === 'NO_RATIFICADO').length;
    const modificados = asignadas.filter(r => Boolean(r.modificadoManualmente || r.esModificadoManualmente)).length;
    const conObservaciones = lista.filter(r => 
      r.validacionDirectorCarrera?.estado === 'OBSERVADO' ||
      r.validacionDirectorAcademico?.estado === 'OBSERVADO' ||
      r.validacionVicerrectorado?.estado === 'OBSERVADO'
    ).length;
    const conSobrecarga = lista.filter(r => Boolean(r.tieneSobrecarga)).length;
    const pctRatificados = asignadas.length > 0 ? Math.round((ratificados / asignadas.length) * 100) : 0;
    const pctNoRatificados = asignadas.length > 0 ? Math.round((noRatificados / asignadas.length) * 100) : 0;
    return {
      total,
      totalAsignadas: asignadas.length,
      acefalas,
      ratificados,
      noRatificados,
      modificados,
      conObservaciones,
      conSobrecarga,
      pctRatificados,
      pctNoRatificados
    };
  });

  public cumplimientosFiltrados = computed(() => {
    let lista = this.cumplimientos();
    const q = this.busquedaCumplimiento().trim().toLowerCase();
    if (q) {
      lista = lista.filter(c => 
        (c.materiaNombre && c.materiaNombre.toLowerCase().includes(q)) ||
        (c.materiaCodigo && c.materiaCodigo.toLowerCase().includes(q)) ||
        (c.carreraNombre && c.carreraNombre.toLowerCase().includes(q)) ||
        (c.sedeNombre && c.sedeNombre.toLowerCase().includes(q)) ||
        (c.sedeCodigo && c.sedeCodigo.toLowerCase().includes(q))
      );
    }
    return lista;
  });

  public kpisCumplimiento = computed(() => {
    const lista = this.cumplimientos();
    let totalMaterias = 0;
    let materiasEvaluadas = 0;
    let totalEstudiantes = 0;
    let estudiantesEvaluaron = 0;
    for (const c of lista) {
      totalMaterias += c.totalMateriasAsignadas || 0;
      materiasEvaluadas += c.materiasEvaluadasDirector || 0;
      totalEstudiantes += c.totalEstudiantesMatriculados || 0;
      estudiantesEvaluaron += c.totalEstudiantesEvaluaron || 0;
    }
    const pctDirector = totalMaterias > 0 ? Math.round((materiasEvaluadas / totalMaterias) * 100) : 0;
    const pctEstudiantes = totalEstudiantes > 0 ? Math.round((estudiantesEvaluaron / totalEstudiantes) * 100) : 0;
    return { totalMaterias, materiasEvaluadas, pctDirector, totalEstudiantes, estudiantesEvaluaron, pctEstudiantes };
  });

  public esVicerrector = computed(() => {
    return this.auth.usuario()?.rol === 'VICERRECTOR';
  });

  public puedeOperar = computed(() => {
    const rol = this.auth.usuario()?.rol;
    return rol === 'DIRECTOR_CARRERA' || rol === 'ADMINISTRADOR_SISTEMA' || rol === 'RESPONSABLE_EVALUACIONES';
  });

  public filtroCarreraNombre = computed(() => {
    const car = this.carreras().find(c => c.careerCode === this.filtroCarreraCodigo);
    return car ? car.careerName : this.filtroCarreraCodigo;
  });

  public totalCompletados = computed(() => this.docentesTotales().filter(d => d.porcentajeEvaluacion === 100).length);
  public totalEnProgreso = computed(() => this.docentesTotales().filter(d => d.porcentajeEvaluacion > 0 && d.porcentajeEvaluacion < 100).length);
  public totalSinEvaluar = computed(() => this.docentesTotales().filter(d => d.porcentajeEvaluacion === 0).length);

  public estudiantesFiltrados = computed(() => {
    let lista = this.estudiantesAvance();
    const q = this.busquedaEstudiante().trim().toLowerCase();
    if (q) {
      lista = lista.filter(e => 
        (e.estudianteNombre && e.estudianteNombre.toLowerCase().includes(q)) || 
        (e.estudianteCodigo && e.estudianteCodigo.toLowerCase().includes(q))
      );
    }
    const estado = this.filtroEstadoEstudiante();
    if (estado === 'completados') {
      lista = lista.filter(e => e.totalMaterias > 0 && e.materiasEvaluadas === e.totalMaterias);
    } else if (estado === 'en_progreso') {
      lista = lista.filter(e => e.materiasEvaluadas > 0 && e.materiasEvaluadas < e.totalMaterias);
    } else if (estado === 'pendientes') {
      lista = lista.filter(e => e.materiasEvaluadas === 0);
    }
    return lista;
  });

  public metricasEstudiantes = computed(() => {
    const todos = this.estudiantesAvance();
    const total = todos.length;
    const completados = todos.filter(e => e.totalMaterias > 0 && e.materiasEvaluadas === e.totalMaterias).length;
    const enProgreso = todos.filter(e => e.materiasEvaluadas > 0 && e.materiasEvaluadas < e.totalMaterias).length;
    const pendientes = todos.filter(e => e.materiasEvaluadas === 0).length;
    return { total, completados, enProgreso, pendientes };
  });

  public docentesFiltrados = computed(() => {
    let lista = this.docentesTotales();
    const texto = this.busquedaTexto().trim().toLowerCase();
    const estado = this.filtroEstado();

    if (estado === 'completados') {
      lista = lista.filter(d => d.porcentajeEvaluacion === 100);
    } else if (estado === 'en_progreso') {
      lista = lista.filter(d => d.porcentajeEvaluacion > 0 && d.porcentajeEvaluacion < 100);
    } else if (estado === 'pendientes') {
      lista = lista.filter(d => d.porcentajeEvaluacion === 0);
    }

    if (texto) {
      lista = lista.filter(d =>
        d.docenteNombre.toLowerCase().includes(texto) ||
        (d.docenteCi && d.docenteCi.toLowerCase().includes(texto)) ||
        d.materias.some(m => m.materiaNombre.toLowerCase().includes(texto) || m.materiaCodigo.toLowerCase().includes(texto))
      );
    }

    return lista;
  });

  public puntajeTotalCalculado = computed(() => {
    return Object.values(this.respuestasMap).reduce((a, b) => a + b, 0);
  });

  public puntajeMaximoCalculado = computed(() => {
    const totalCrit = this.instrumentoVigente()?.totalCriterios || 20;
    return totalCrit * (this.instrumentoVigente()?.escalaMax || 5);
  });

  public porcentajeCalculado = computed(() => {
    const max = this.puntajeMaximoCalculado();
    if (!max) return 0;
    return Math.round((this.puntajeTotalCalculado() / max) * 100);
  });

  public formularioCompleto(): boolean {
    const inst = this.instrumentoVigente();
    if (!inst || !inst.secciones) return false;
    let todosRespondidos = true;
    for (const sec of inst.secciones) {
      for (const crit of sec.criterios) {
        if (!this.respuestasMap[crit.id]) {
          todosRespondidos = false;
          break;
        }
      }
    }
    return todosRespondidos && !!this.formFechaAplicacion;
  }

  public ngOnInit(): void {
    const hoy = new Date();
    this.formFechaAplicacion = hoy.toISOString().substring(0, 10);
    this.formHoraAplicacion = hoy.toTimeString().substring(0, 5);

    if (this.esTalentoHumano()) {
      this.vistaActiva.set('ratificaciones');
    }

    this.cargarEstadoPeriodo();
    this.cargarVentanasValidacion();
    this.cargarInstrumentoVigente();
    if (this.esAdminOResponsable()) {
      this.cargarTodosInstrumentos();
    }
    this.cargarSedes();
    if (this.esTalentoHumano()) {
      this.cargarRatificaciones();
    }
  }

  public ngOnDestroy(): void {
    this._detenerTemporizadorSemestres();
  }

  public cargarInstrumentoVigente(): void {
    this.evaluacionService.obtenerInstrumentoVigente().subscribe({
      next: inst => this.instrumentoVigente.set(inst),
      error: () => console.warn('No se pudo cargar el instrumento vigente')
    });
  }

  public cargarTodosInstrumentos(): void {
    this.evaluacionService.listarInstrumentos().subscribe({
      next: lista => this.instrumentos.set(lista),
      error: () => console.warn('No se pudieron listar los instrumentos')
    });
  }

  public ponerEnVigencia(inst: EvaluacionInstrumento): void {
    this.evaluacionService.ponerEnVigencia(inst.id).subscribe({
      next: updated => {
        this.mostrarToast(`El test '${updated.titulo}' ahora está en VIGENCIA.`);
        this.cargarTodosInstrumentos();
        this.cargarInstrumentoVigente();
      },
      error: () => this.mostrarToast('Error al poner en vigencia el test')
    });
  }

  public onGestionChange(nuevaGestion: string): void {
    this.storage.setGestionActiva(nuevaGestion);
    this.recargarPlan();
  }

  public onSedeChange(codigoSede: string): void {
    this.filtroSedeCodigo = codigoSede;
    this.filtroCarreraCodigo = '';
    this.carreras.set([]);
    this.docentesTotales.set([]);
    this.cargarCarreras(codigoSede);
  }

  public onCarreraChange(codigoCarrera: string): void {
    this.filtroCarreraCodigo = codigoCarrera;
    this.recargarPlan();
  }

  public recargarPlan(): void {
    if (this.filtroSedeCodigo && this.filtroCarreraCodigo) {
      this.cargarDocentesReales(this.filtroSedeCodigo, this.filtroCarreraCodigo);
      this.cargarAvanceEstudiantes(this.filtroSedeCodigo, this.filtroCarreraCodigo);
      this.cargarEstadosSemestres(this.filtroSedeCodigo, this.filtroCarreraCodigo);
    }
    if (this.vistaActiva() === 'ratificaciones') {
      this.cargarRatificaciones();
    } else if (this.vistaActiva() === 'cumplimiento') {
      this.cargarCumplimiento();
    }
  }

  public cargarEstadoPeriodo(): void {
    this.evaluacionService.obtenerEstadoPeriodo().subscribe({
      next: estado => {
        this.periodoEvaluacionAbierto.set(estado.periodoEvaluacionDocenteAbierto);
      },
      error: err => console.warn('Error al obtener estado del período:', err)
    });
  }

  public conmutarPeriodoEvaluacion(): void {
    if (!this.esAdmin()) return;
    this.conmutandoPeriodo.set(true);
    const nuevoEstado = !this.periodoEvaluacionAbierto();
    this.evaluacionService.conmutarPeriodo(nuevoEstado).subscribe({
      next: res => {
        this.periodoEvaluacionAbierto.set(res.periodoEvaluacionDocenteAbierto);
        this.conmutandoPeriodo.set(false);
        this.modalCierrePeriodo.set(false);
        this.mostrarToast(res.periodoEvaluacionDocenteAbierto
          ? 'Período de evaluación docente ABIERTO con éxito.'
          : 'Período de evaluación docente CERRADO institucionalmente.');
      },
      error: () => {
        this.conmutandoPeriodo.set(false);
        this.mostrarToast('Error al modificar el estado del período.');
      }
    });
  }

  public cambiarARatificaciones(): void {
    this.vistaActiva.set('ratificaciones');
    this.cargarVentanasValidacion();
    this.cargarRatificaciones();
  }

  public cargarRatificaciones(): void {
    this.cargandoRatificaciones.set(true);
    const gestion = this.storage.gestionActiva();
    const sede = this.filtroSedeCodigo || undefined;
    const carrera = this.filtroCarreraCodigo || undefined;
    const estado = this.filtroRatificacionEstado() !== 'MODIFICADO' ? this.filtroRatificacionEstado() : undefined;
    this.evaluacionService.listarReporteRatificados(gestion, sede, carrera, estado).subscribe({
      next: lista => {
        this.ratificaciones.set(lista || []);
        this.cargandoRatificaciones.set(false);
      },
      error: err => {
        console.warn('Error al cargar reporte de ratificaciones:', err);
        this.cargandoRatificaciones.set(false);
        this.mostrarToast('No se pudo cargar el reporte de ratificaciones.');
      }
    });
  }

  public obtenerEstadoRatificacion(doc: DocenteEvaluacionRow, mat: MateriaDocenteItem): {
    estado: 'RATIFICADO' | 'NO_RATIFICADO';
    modificadoManualmente: boolean;
    modificadoPor?: string;
    motivo?: string;
  } {
    // 1. Obtener la ratificación guardada en el item o en el listado reactivo
    const r = mat.ratificacion || this.ratificaciones().find(item =>
      item.materiaCodigo.trim().toUpperCase() === mat.materiaCodigo.trim().toUpperCase() &&
      item.docenteNombre.trim().toUpperCase() === doc.docenteNombre.trim().toUpperCase()
    );

    if (r) {
      mat.ratificacion = r;
      const esManual = Boolean(r.modificadoManualmente || r.esModificadoManualmente);
      const motivo = r.motivoModificacion;
      const modPor = r.modificadoPorNombre || r.modificadoPor || r.modificadoPorUsuario;

      // Si fue modificado manualmente por autoridad, se respeta estrictamente su decisión
      if (esManual) {
        const estadoManual = (r.estadoFinal || r.estadoDefinitivo || '').toUpperCase();
        return {
          estado: estadoManual === 'RATIFICADO' ? 'RATIFICADO' : 'NO_RATIFICADO',
          modificadoManualmente: true,
          modificadoPor: modPor,
          motivo: motivo
        };
      }
    }

    // 2. Si no es modificación manual, calcular estrictamente según la nota consolidada oficial (>= 71 RATIFICADO)
    const notaConsolidada = mat.consolidado?.puntajeFinal100;
    const notaRatif = r ? (r.notaFinal100 ?? r.notaFinal) : undefined;
    const nota = (notaConsolidada !== undefined && notaConsolidada !== null)
      ? Number(notaConsolidada)
      : Number(notaRatif || 0);

    return {
      estado: nota >= 71 ? 'RATIFICADO' : 'NO_RATIFICADO',
      modificadoManualmente: false
    };
  }

  public abrirModalRatificarDesdeDocente(doc: DocenteEvaluacionRow, mat: MateriaDocenteItem): void {
    if (mat.ratificacion) {
      this.abrirModalModificarRatificacion(mat.ratificacion);
      return;
    }

    const matKey = mat.materiaCodigo.trim().toUpperCase();
    const docKey = doc.docenteNombre.trim().toUpperCase();
    const encontrada = this.ratificaciones().find(r =>
      r.materiaCodigo.trim().toUpperCase() === matKey &&
      r.docenteNombre.trim().toUpperCase() === docKey
    );

    if (encontrada) {
      mat.ratificacion = encontrada;
      this.abrirModalModificarRatificacion(encontrada);
      return;
    }

    const gestion = this.storage.gestionActiva();
    this.cargandoRatificaciones.set(true);
    this.evaluacionService.listarReporteRatificados(gestion, this.filtroSedeCodigo, this.filtroCarreraCodigo).subscribe({
      next: lista => {
        this.cargandoRatificaciones.set(false);
        this.ratificaciones.set(lista || []);
        const rItem = (lista || []).find(r =>
          r.materiaCodigo.trim().toUpperCase() === matKey &&
          r.docenteNombre.trim().toUpperCase() === docKey
        );
        if (rItem) {
          mat.ratificacion = rItem;
          this.abrirModalModificarRatificacion(rItem);
        } else {
          this.mostrarToast('No se encontró el registro de ratificación para esta materia.');
        }
      },
      error: () => {
        this.cargandoRatificaciones.set(false);
        this.mostrarToast('No se pudo sincronizar la ratificación para esta materia.');
      }
    });
  }

  public abrirModalModificarRatificacion(r: DocenteRatificacionMateria): void {
    this.ratificacionParaModificar.set(r);
    this.nuevoEstadoRatificacion.set(r.estadoFinal === 'RATIFICADO' ? 'NO_RATIFICADO' : 'RATIFICADO');
    this.motivoModificacionRatificacion = r.motivoModificacion || '';
  }

  public cerrarModalModificarRatificacion(): void {
    this.ratificacionParaModificar.set(null);
    this.motivoModificacionRatificacion = '';
  }

  public guardarModificacionRatificacion(): void {
    const item = this.ratificacionParaModificar();
    if (!item) return;
    const motivo = (this.motivoModificacionRatificacion || '').trim();
    if (motivo.length < 5) {
      this.mostrarToast('El motivo de la modificación debe tener al menos 5 caracteres.');
      return;
    }
    this.guardandoRatificacion.set(true);
    const req$ = item.id
      ? this.evaluacionService.modificarRatificacion(item.id, {
          nuevoEstado: this.nuevoEstadoRatificacion(),
          motivo: motivo
        })
      : this.evaluacionService.modificarRatificacionPorClave({
          gestion: item.gestion || this.storage.gestionActiva(),
          sedeCodigo: item.sedeCodigo,
          carreraCodigo: item.carreraCodigo,
          materiaCodigo: item.materiaCodigo,
          grupoCodigo: item.grupoCodigo || '',
          docenteCi: item.docenteCi || '',
          nuevoEstado: this.nuevoEstadoRatificacion(),
          motivo: motivo
        });

    req$.subscribe({
      next: actualizado => {
        this.guardandoRatificacion.set(false);
        if (item.id) {
          this.ratificaciones.update(list => list.map(r => r.id === item.id ? actualizado : r));
        } else {
          this.cargarRatificaciones();
        }

        // Actualizar reactivamente también en el listado de docentes
        this.docentesTotales.update(docs => docs.map(doc => {
          const matIndex = doc.materias.findIndex(m =>
            m.materiaCodigo.trim().toUpperCase() === actualizado.materiaCodigo.trim().toUpperCase() &&
            doc.docenteNombre.trim().toUpperCase() === actualizado.docenteNombre.trim().toUpperCase()
          );
          if (matIndex >= 0) {
            const nuevasMaterias = [...doc.materias];
            nuevasMaterias[matIndex] = {
              ...nuevasMaterias[matIndex],
              ratificacion: actualizado
            };
            return { ...doc, materias: nuevasMaterias };
          }
          return doc;
        }));

        this.cerrarModalModificarRatificacion();
        this.mostrarToast(`Ratificación actualizada con éxito para ${item.docenteNombre}.`);
      },
      error: err => {
        this.guardandoRatificacion.set(false);
        this.mostrarToast(err?.error?.message || 'Error al actualizar la ratificación.');
      }
    });
  }

  public descargarReporteRatificacionesExcel(): void {
    const lista = this.ratificacionesFiltradas();
    if (lista.length === 0) {
      this.mostrarToast('No hay datos para exportar.');
      return;
    }
    const headers = [
      'Gestión',
      'Sede',
      'Carrera',
      'Docente',
      'CI',
      'Código Materia',
      'Materia',
      'Grupo',
      'Nota Director (50)',
      'Nota Estudiantes (50)',
      'Nota Final (100)',
      'Estado Calculado',
      'Estado Final (Ratificación)',
      'Modificado Manualmente',
      'Modificado Por',
      'Motivo Modificación',
      'Fecha Modificación'
    ];
    const rows = lista.map(r => [
      `"${r.gestion || ''}"`,
      `"${r.sedeNombre || r.sedeCodigo || ''}"`,
      `"${r.carreraNombre || r.carreraCodigo || ''}"`,
      `"${r.docenteNombre || ''}"`,
      `"${r.docenteCi || ''}"`,
      `"${r.materiaCodigo || ''}"`,
      `"${r.materiaNombre || ''}"`,
      `"${r.grupoCodigo || ''}"`,
      r.notaDirector50 !== undefined && r.notaDirector50 !== null ? r.notaDirector50 : '',
      r.notaEstudiantes50 !== undefined && r.notaEstudiantes50 !== null ? r.notaEstudiantes50 : '',
      r.notaFinal100 !== undefined && r.notaFinal100 !== null ? r.notaFinal100 : '',
      `"${r.estadoCalculado || ''}"`,
      `"${r.estadoFinal || ''}"`,
      `"${r.modificadoManualmente ? 'SÍ' : 'NO'}"`,
      `"${r.modificadoPorNombre || r.modificadoPor || ''}"`,
      `"${(r.motivoModificacion || '').replace(/"/g, '""')}"`,
      `"${r.modificadoEn || ''}"`
    ]);
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_ratificacion_docentes_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.mostrarToast('Reporte CSV descargado con éxito.');
  }

  public descargarReporteRatificacionesPdf(): void {
    const lista = this.ratificacionesFiltradas();
    if (lista.length === 0) {
      this.mostrarToast('No hay datos para generar el PDF.');
      return;
    }
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 215.9;
    const pageHeight = 279.4;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;
    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 247, g: 249, b: 252 };
    const border = { r: 215, g: 222, b: 232 };
    const green = { r: 16, g: 130, b: 80 };
    const red = { r: 185, g: 28, b: 28 };

    const fechaStr = new Date().toLocaleDateString('es-ES', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const dibujarCabecera = (pagActual: number) => {
      try {
        pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8.5, 36, 8.1);
      } catch (e) {
        console.warn('Logo error', e);
      }
      const textStartX = margin + 40;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 11);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA) · TALENTO HUMANO', textStartX, 14.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text('REPORTE OFICIAL DE RATIFICACIÓN DOCENTE POR ASIGNATURA', textStartX, 19);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`Emisión: ${fechaStr}`, pageWidth - margin, 11, { align: 'right' });
      pdf.text(`Gestión: ${this.storage.gestionActiva()}`, pageWidth - margin, 15, { align: 'right' });
      pdf.text(`Página ${pagActual}`, pageWidth - margin, 19, { align: 'right' });

      pdf.setDrawColor(purple.r, purple.g, purple.b);
      pdf.setLineWidth(0.5);
      pdf.line(margin, 23, pageWidth - margin, 23);
    };

    const dibujarCabeceraTabla = (currY: number): number => {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.2);
      pdf.rect(margin, currY, contentWidth, 7, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);

      pdf.text('#', margin + 3, currY + 4.5);
      pdf.text('DOCENTE / C.I.', margin + 10, currY + 4.5);
      pdf.text('ASIGNATURA (CÓD - G)', margin + 70, currY + 4.5);
      pdf.text('SEDE / CARRERA', margin + 120, currY + 4.5);
      pdf.text('DIR.', margin + 152, currY + 4.5, { align: 'center' });
      pdf.text('EST.', margin + 162, currY + 4.5, { align: 'center' });
      pdf.text('FINAL', margin + 172, currY + 4.5, { align: 'center' });
      pdf.text('RATIFICACIÓN', margin + contentWidth - 2, currY + 4.5, { align: 'right' });

      return currY + 7;
    };

    let paginaActual = 1;
    dibujarCabecera(paginaActual);
    let y = 30;
    y = dibujarCabeceraTabla(y);

    lista.forEach((item, index) => {
      const rowHeight = 7;
      if (y + rowHeight > pageHeight - 25) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        y = 30;
        y = dibujarCabeceraTabla(y);
      }

      if (index % 2 === 1) {
        pdf.setFillColor(252, 253, 255);
        pdf.rect(margin, y, contentWidth, rowHeight, 'F');
      }

      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.1);
      pdf.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(String(index + 1), margin + 3, y + 4.5);

      pdf.setFont('helvetica', 'bold');
      const docNom = item.docenteNombre.length > 32 ? item.docenteNombre.slice(0, 32) + '...' : item.docenteNombre;
      pdf.text(docNom, margin + 10, y + 4.5);

      pdf.setFont('helvetica', 'normal');
      const matNom = item.materiaNombre.length > 25 ? item.materiaNombre.slice(0, 25) + '...' : item.materiaNombre;
      pdf.text(`${matNom} (${item.materiaCodigo}-${item.grupoCodigo || '1'})`, margin + 70, y + 4.5);

      const sedCar = `${item.sedeCodigo} - ${(item.carreraNombre || item.carreraCodigo || '').slice(0, 16)}`;
      pdf.text(sedCar, margin + 120, y + 4.5);

      pdf.text(item.notaDirector50 !== null ? Number(item.notaDirector50).toFixed(1) : '—', margin + 152, y + 4.5, { align: 'center' });
      pdf.text(item.notaEstudiantes50 !== null ? Number(item.notaEstudiantes50).toFixed(1) : '—', margin + 162, y + 4.5, { align: 'center' });

      pdf.setFont('helvetica', 'bold');
      pdf.text(item.notaFinal100 !== null ? Number(item.notaFinal100).toFixed(1) : '0.0', margin + 172, y + 4.5, { align: 'center' });

      if (item.estadoFinal === 'RATIFICADO') {
        pdf.setTextColor(green.r, green.g, green.b);
        pdf.text('RATIFICADO', margin + contentWidth - 2, y + 4.5, { align: 'right' });
      } else {
        pdf.setTextColor(red.r, red.g, red.b);
        pdf.text('NO RATIFICADO', margin + contentWidth - 2, y + 4.5, { align: 'right' });
      }

      y += rowHeight;
    });

    if (y + 25 > pageHeight - 15) {
      pdf.addPage();
      paginaActual++;
      dibujarCabecera(paginaActual);
      y = 35;
    } else {
      y += 10;
    }

    const firmaWidth = 50;
    const firma1X = margin + 25;
    const firma2X = pageWidth - margin - firmaWidth - 25;
    pdf.setDrawColor(muted.r, muted.g, muted.b);
    pdf.setLineWidth(0.3);
    pdf.line(firma1X, y + 12, firma1X + firmaWidth, y + 12);
    pdf.line(firma2X, y + 12, firma2X + firmaWidth, y + 12);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('TALENTO HUMANO INSTITUCIONAL', firma1X + firmaWidth / 2, y + 16, { align: 'center' });
    pdf.text('VICERRECTORADO ACADÉMICO', firma2X + firmaWidth / 2, y + 16, { align: 'center' });

    pdf.save(`reporte_ratificacion_docentes_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}.pdf`);
    this.mostrarToast('Reporte PDF de ratificación generado con éxito.');
  }

  // =========================================================================
  // GOBERNANZA DE VENTANAS DE VALIDACIÓN POR ROL
  // =========================================================================

  public cargarVentanasValidacion(): void {
    this.evaluacionService.obtenerVentanasValidacion().subscribe({
      next: config => {
        this.ventanasValidacion.set(config);
      },
      error: err => {
        console.warn('Error al cargar configuración de ventanas de validación:', err);
      }
    });
  }

  public toggleVentanaDirectorCarrera(): void {
    const actual = this.ventanasValidacion();
    const nuevo = actual ? !actual.validacionDirectorCarreraHabilitada : false;
    this.guardandoVentanas.set(true);
    this.evaluacionService.actualizarVentanasValidacion({
      validacionDirectorCarreraHabilitada: nuevo,
      validacionDirectorAcademicoHabilitada: actual ? actual.validacionDirectorAcademicoHabilitada : true
    }).subscribe({
      next: res => {
        this.guardandoVentanas.set(false);
        this.ventanasValidacion.set(res);
        this.mostrarToast(`Validaciones de Directores de Carrera ${res.validacionDirectorCarreraHabilitada ? 'HABILITADAS' : 'DESHABILITADAS'}.`);
      },
      error: err => {
        this.guardandoVentanas.set(false);
        this.mostrarToast(err?.error?.message || 'Error al actualizar ventana de validación.');
      }
    });
  }

  public toggleVentanaDirectorAcademico(): void {
    const actual = this.ventanasValidacion();
    const nuevo = actual ? !actual.validacionDirectorAcademicoHabilitada : false;
    this.guardandoVentanas.set(true);
    this.evaluacionService.actualizarVentanasValidacion({
      validacionDirectorCarreraHabilitada: actual ? actual.validacionDirectorCarreraHabilitada : true,
      validacionDirectorAcademicoHabilitada: nuevo
    }).subscribe({
      next: res => {
        this.guardandoVentanas.set(false);
        this.ventanasValidacion.set(res);
        this.mostrarToast(`Validaciones de Dirección Académica ${res.validacionDirectorAcademicoHabilitada ? 'HABILITADAS' : 'DESHABILITADAS'}.`);
      },
      error: err => {
        this.guardandoVentanas.set(false);
        this.mostrarToast(err?.error?.message || 'Error al actualizar ventana de validación.');
      }
    });
  }

  // =========================================================================
  // CIERRE DE PERÍODO Y REPORTES DE VERSIÓN (v1, v2...)
  // =========================================================================

  public abrirModalCerrarPeriodoCorte(): void {
    if (!this.filtroSedeCodigo) {
      this.mostrarToast('Seleccione una Sede antes de cerrar el período.');
      return;
    }
    this.modalCerrarPeriodoVisible.set(true);
  }

  public cerrarModalCerrarPeriodoCorte(): void {
    this.modalCerrarPeriodoVisible.set(false);
  }

  public ejecutarCerrarPeriodoYGenerarCorte(): void {
    if (!this.filtroSedeCodigo) return;
    this.cerrandoPeriodoCorte.set(true);
    const gestion = this.storage.gestionActiva();
    this.evaluacionService.cerrarPeriodoYGenerarCorte(
      gestion,
      this.filtroSedeCodigo,
      this.filtroCarreraCodigo || undefined
    ).subscribe({
      next: (res: CerrarPeriodoResponse) => {
        this.cerrandoPeriodoCorte.set(false);
        this.modalCerrarPeriodoVisible.set(false);
        if (res.ventanas) {
          this.ventanasValidacion.set(res.ventanas);
        }
        this.mostrarToast(
          `Período cerrado. Versiones generadas: ${res.versionesGeneradas} (carreras sin cambios: ${res.carrerasSinCambios}).`
        );
        if (res.versiones && res.versiones.length > 0) {
          this.abrirModalHistorialCortes(res.versiones[0].id);
        }
      },
      error: err => {
        this.cerrandoPeriodoCorte.set(false);
        this.mostrarToast(err?.error?.message || 'Error al cerrar período y generar versiones.');
      }
    });
  }

  public abrirModalHistorialCortes(preselectId?: number): void {
    if (!this.filtroSedeCodigo) {
      this.mostrarToast('Seleccione una Sede para consultar los reportes de versión.');
      return;
    }
    this.modalHistorialCortesVisible.set(true);
    this.cargandoCortes.set(true);
    this.corteSeleccionado.set(null);
    this.evaluacionService.listarCortes(
      this.storage.gestionActiva(),
      this.filtroSedeCodigo,
      this.filtroCarreraCodigo || undefined
    ).subscribe({
      next: (lista: CorteVersionResumen[]) => {
        this.cargandoCortes.set(false);
        this.listaCortes.set(lista || []);
        const targetId = preselectId || (lista && lista.length > 0 ? lista[0].id : undefined);
        if (targetId) {
          this.seleccionarCorteDetalle(targetId);
        }
      },
      error: () => {
        this.cargandoCortes.set(false);
        this.listaCortes.set([]);
      }
    });
  }

  public cerrarModalHistorialCortes(): void {
    this.modalHistorialCortesVisible.set(false);
    this.corteSeleccionado.set(null);
  }

  public seleccionarCorteDetalle(id: number): void {
    this.cargandoDetalleCorte.set(true);
    this.evaluacionService.obtenerDetalleCorte(id).subscribe({
      next: (det: CorteVersionDetalle) => {
        this.cargandoDetalleCorte.set(false);
        this.corteSeleccionado.set(det);
        this.filtroSoloCambiosCorte.set(det.resumen.versionNumero > 1);
      },
      error: () => {
        this.cargandoDetalleCorte.set(false);
        this.mostrarToast('No se pudo cargar el detalle de la versión.');
      }
    });
  }

  public descargarCorteSeleccionadoExcel(): void {
    const det = this.corteSeleccionado();
    if (!det) return;
    this.descargarCorteExcelPorResumen(det.resumen);
  }

  public descargarCorteExcelPorResumen(res: CorteVersionResumen): void {
    this.evaluacionService.descargarCorteExcel(res.id).subscribe({
      next: blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `CORTE_v${res.versionNumero}_${res.carreraCodigo}_${res.sedeCodigo}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => this.mostrarToast('Error al descargar el Excel de la versión.')
    });
  }

  public descargarCorteSeleccionadoPdf(): void {
    const det = this.corteSeleccionado();
    if (!det) return;
    this.generarPdfCorte(det, this.filtroSoloCambiosCorte());
  }

  public descargarCortePdfPorResumen(res: CorteVersionResumen): void {
    const actual = this.corteSeleccionado();
    if (actual && actual.resumen.id === res.id) {
      this.generarPdfCorte(actual, false);
      return;
    }
    this.evaluacionService.obtenerDetalleCorte(res.id).subscribe({
      next: (det: CorteVersionDetalle) => this.generarPdfCorte(det, false),
      error: () => this.mostrarToast('Error al obtener el detalle para generar el PDF de la versión.')
    });
  }

  private generarPdfCorte(det: CorteVersionDetalle, soloCambios: boolean): void {
    const res = det.resumen;
    const itemsBase = det.items || [];
    const filas = (soloCambios && res.versionNumero > 1)
      ? itemsBase.filter(it => it.cambiado)
      : itemsBase;

    if (filas.length === 0) {
      this.mostrarToast('No hay registros para exportar en el PDF de esta versión.');
      return;
    }

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 279.4;
    const pageHeight = 215.9;
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;
    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 245, g: 247, b: 251 };
    const border = { r: 215, g: 222, b: 232 };
    const green = { r: 16, g: 130, b: 80 };
    const red = { r: 185, g: 28, b: 28 };
    const amberBg = { r: 254, g: 243, b: 199 };

    const fechaCorteStr = res.fechaCorte
      ? new Date(res.fechaCorte).toLocaleDateString('es-ES', {
          day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        })
      : '-';
    const vistaLabel = (soloCambios && res.versionNumero > 1)
      ? `Solo Cambios vs v${res.versionNumero - 1} (${filas.length} reg.)`
      : `Estado Completo (${filas.length} reg.)`;

    const dibujarCabecera = (pagActual: number) => {
      try {
        pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8, 34, 7.7);
      } catch (e) {
        console.warn('Logo error', e);
      }
      const textStartX = margin + 38;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 10.5);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA) · REPORTE DE VERSIÓN POR CIERRE DE PERÍODO', textStartX, 14);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(`CORTE v${res.versionNumero} — ${res.carreraNombre || res.carreraCodigo} (${res.sedeCodigo} / ${res.gestion})`, textStartX, 18);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`Generado por: ${res.generadoPor || 'Sistema'} · Fecha corte: ${fechaCorteStr}`, pageWidth - margin, 10.5, { align: 'right' });
      pdf.text(`${vistaLabel} · Modificadas: ${res.materiasModificadas}/${res.totalMaterias}`, pageWidth - margin, 14.5, { align: 'right' });
      pdf.text(`Página ${pagActual}`, pageWidth - margin, 18.5, { align: 'right' });

      pdf.setDrawColor(purple.r, purple.g, purple.b);
      pdf.setLineWidth(0.5);
      pdf.line(margin, 21.5, pageWidth - margin, 21.5);
    };

    const colX = {
      num: margin,
      cod: margin + 8,
      mat: margin + 31,
      doc: margin + 91,
      nota: margin + 145,
      est: margin + 159,
      val: margin + 188,
      chg: margin + 214
    };

    const dibujarCabeceraTabla = (currY: number): number => {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.2);
      pdf.rect(margin, currY, contentWidth, 6.5, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);

      pdf.text('#', colX.num + 2, currY + 4.3);
      pdf.text('CÓD / GRUPO', colX.cod, currY + 4.3);
      pdf.text('ASIGNATURA', colX.mat, currY + 4.3);
      pdf.text('DOCENTE / C.I.', colX.doc, currY + 4.3);
      pdf.text('NOTA', colX.nota + 6, currY + 4.3, { align: 'center' });
      pdf.text('ESTADO', colX.est, currY + 4.3);
      pdf.text('DC / DA / VR', colX.val, currY + 4.3);
      pdf.text('CAMBIOS VS ANTERIOR', colX.chg, currY + 4.3);
      return currY + 6.5;
    };

    let paginaActual = 1;
    dibujarCabecera(paginaActual);
    let y = 24.5;
    y = dibujarCabeceraTabla(y);

    filas.forEach((it, index) => {
      const matLines = pdf.splitTextToSize(`${it.materiaNombre || ''}${!it.materiaHabilitada ? ' [Deshab.]' : ''}`, 57);
      const docLines = pdf.splitTextToSize(`${it.docenteNombre || 'SIN DOCENTE'}${it.docenteCi ? ' (CI: ' + it.docenteCi + ')' : ''}`, 51);
      const chgText = it.cambiado ? (it.detalleCambio || it.tipoCambio || 'Modificado') : (res.versionNumero === 1 ? 'Línea base' : 'Sin cambios');
      const chgLines = pdf.splitTextToSize(chgText, pageWidth - margin - colX.chg - 1);
      const maxLines = Math.max(matLines.length, docLines.length, chgLines.length, 1);
      const rowHeight = Math.max(6.2, maxLines * 3.4 + 2.4);

      if (y + rowHeight > pageHeight - 14) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        y = 24.5;
        y = dibujarCabeceraTabla(y);
      }

      if (it.cambiado) {
        pdf.setFillColor(amberBg.r, amberBg.g, amberBg.b);
        pdf.rect(margin, y, contentWidth, rowHeight, 'F');
      } else if (index % 2 === 1) {
        pdf.setFillColor(250, 251, 253);
        pdf.rect(margin, y, contentWidth, rowHeight, 'F');
      }

      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.1);
      pdf.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      const textY = y + 4;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.3);
      pdf.setTextColor(dark.r, dark.g, dark.b);

      pdf.text(String(index + 1), colX.num + 2, textY);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`${it.materiaCodigo || ''} ${it.grupoCodigo || ''}`.trim(), colX.cod, textY);

      pdf.setFont('helvetica', 'normal');
      pdf.text(matLines, colX.mat, textY);
      pdf.text(docLines, colX.doc, textY);

      pdf.setFont('helvetica', 'bold');
      pdf.text(it.notaFinal !== null && it.notaFinal !== undefined ? Number(it.notaFinal).toFixed(1) : '0.0', colX.nota + 6, textY, { align: 'center' });

      if (it.acefala) {
        pdf.setTextColor(red.r, red.g, red.b);
      } else if (it.estadoDefinitivo === 'RATIFICADO') {
        pdf.setTextColor(green.r, green.g, green.b);
      } else {
        pdf.setTextColor(dark.r, dark.g, dark.b);
      }
      pdf.text((it.estadoDefinitivo || '-').slice(0, 18), colX.est, textY);

      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(muted.r, muted.g, muted.b);
      const abrev = (v?: string) => !v ? '-' : (v.startsWith('VAL') ? 'V' : v.startsWith('OBS') ? 'O' : 'P');
      pdf.text(`${abrev(it.validacionDirectorCarrera)} / ${abrev(it.validacionDirectorAcademico)} / ${abrev(it.validacionVicerrectorado)}`, colX.val, textY);

      pdf.setTextColor(it.cambiado ? 146 : muted.r, it.cambiado ? 64 : muted.g, it.cambiado ? 14 : muted.b);
      pdf.setFont('helvetica', it.cambiado ? 'bold' : 'normal');
      pdf.text(chgLines, colX.chg, textY);

      y += rowHeight;
    });

    pdf.save(`CORTE_v${res.versionNumero}_${res.carreraCodigo}_${res.sedeCodigo}.pdf`);
    this.mostrarToast(`PDF de versión v${res.versionNumero} generado con éxito.`);
  }

  // =========================================================================
  // OBSERVACIONES MULTINIVEL (DIRECTOR CARRERA, DIR ACADÉMICO, VICERRECTOR)
  // =========================================================================

  public abrirModalObservacion(r: DocenteRatificacionMateria, rol: 'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL', estadoForzado?: 'VALIDADO' | 'OBSERVADO'): void {
    this.itemObservacionSeleccionado.set(r);
    this.rolObservacionSeleccionado.set(rol);
    let valActual: ValidacionRol | null | undefined = null;
    if (rol === 'DIRECTOR_CARRERA') valActual = r.validacionDirectorCarrera;
    else if (rol === 'DIRECTOR_ACADEMICO') valActual = r.validacionDirectorAcademico;
    else if (rol === 'VICERRECTOR_INSTITUCIONAL') valActual = r.validacionVicerrectorado;

    this.validacionRolActual.set(valActual || null);
    const estadoInicial: 'VALIDADO' | 'OBSERVADO' = estadoForzado
      || (valActual?.estado === 'OBSERVADO' ? 'OBSERVADO' : 'VALIDADO');
    this.estadoObservacionForm.set(estadoInicial);
    this.textoObservacionForm.set(valActual?.observacion || '');
    this.archivoPdfSeleccionado = null;
    this.nombreArchivoPdf.set(valActual?.adjuntoPdfNombre || '');
    this.urlArchivoPdf.set(valActual?.adjuntoPdfUrl || '');
    this.modalObservacionVisible.set(true);
  }

  public cerrarModalObservacion(): void {
    this.modalObservacionVisible.set(false);
    this.pendienteDeshabilitarProyeccion.set(null);
    this.itemObservacionSeleccionado.set(null);
    this.validacionRolActual.set(null);
    this.textoObservacionForm.set('');
    this.archivoPdfSeleccionado = null;
    this.nombreArchivoPdf.set('');
    this.urlArchivoPdf.set('');
  }

  public onArchivoPdfChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        this.mostrarToast('Solo se permiten documentos en formato PDF.');
        input.value = '';
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        this.mostrarToast('El documento PDF no debe exceder 10 MB.');
        input.value = '';
        return;
      }
      this.archivoPdfSeleccionado = file;
      this.nombreArchivoPdf.set(file.name);
      this.urlArchivoPdf.set('');
    }
  }

  public guardarObservacionRol(): void {
    const r = this.itemObservacionSeleccionado();
    if (!r) return;
    const rol = this.rolObservacionSeleccionado();
    const estado = this.estadoObservacionForm();
    const obs = this.textoObservacionForm().trim();

    const pendienteDeshab = this.pendienteDeshabilitarProyeccion();
    if (pendienteDeshab && estado !== 'OBSERVADO') {
      this.mostrarToast('Para deshabilitar un grupo con docente debés seleccionar OBSERVADO e indicar el motivo.');
      return;
    }

    if (estado === 'OBSERVADO' && obs.length < 5) {
      this.mostrarToast('Por favor describe la observación con al menos 5 caracteres.');
      return;
    }

    this.guardandoObservacionRol.set(true);
    const req: GuardarValidacionRolRequest = {
      gestion: r.gestion || this.storage.gestionActiva(),
      sedeCodigo: r.sedeCodigo,
      carreraCodigo: r.carreraCodigo,
      materiaCodigo: r.materiaCodigo,
      materiaNombre: r.materiaNombre,
      grupoCodigo: r.grupoCodigo || '',
      docenteCi: r.docenteCi || '',
      docenteNombre: r.docenteNombre || '',
      nivelRol: rol,
      estado: estado,
      observacion: obs
    };

    this.evaluacionService.guardarValidacionRol(req, this.archivoPdfSeleccionado || undefined).subscribe({
      next: validacionGuardada => {
        this.guardandoObservacionRol.set(false);
        this.mostrarToast(`Validación de ${rol.replace('_', ' ')} guardada correctamente.`);
        this.ratificaciones.update(lista => lista.map(item => {
          if (item.materiaCodigo === r.materiaCodigo && (item.grupoCodigo || '') === (r.grupoCodigo || '') && (item.docenteCi || '') === (r.docenteCi || '')) {
            const updated = { ...item };
            if (rol === 'DIRECTOR_CARRERA') updated.validacionDirectorCarrera = validacionGuardada;
            else if (rol === 'DIRECTOR_ACADEMICO') updated.validacionDirectorAcademico = validacionGuardada;
            else if (rol === 'VICERRECTOR_INSTITUCIONAL') updated.validacionVicerrectorado = validacionGuardada;
            return updated;
          }
          return item;
        }));
        this.cerrarModalObservacion();
        if (pendienteDeshab) {
          this.ejecutarToggleProyeccionMateria(pendienteDeshab, false);
        }
      },
      error: err => {
        this.guardandoObservacionRol.set(false);
        this.mostrarToast(err?.error?.message || 'Error al guardar la observación.');
      }
    });
  }

  private obtenerPendientesValidacion(rol: 'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL'): DocenteRatificacionMateria[] {
    return this.ratificaciones().filter(r => {
      if (rol === 'DIRECTOR_CARRERA') return !r.validacionDirectorCarrera || r.validacionDirectorCarrera.estado === 'PENDIENTE';
      if (rol === 'DIRECTOR_ACADEMICO') return !r.validacionDirectorAcademico || r.validacionDirectorAcademico.estado === 'PENDIENTE';
      return !r.validacionVicerrectorado || r.validacionVicerrectorado.estado === 'PENDIENTE';
    });
  }

  public validarTodaLaCarrera(rol: 'DIRECTOR_CARRERA' | 'DIRECTOR_ACADEMICO' | 'VICERRECTOR_INSTITUCIONAL'): void {
    const pendientes = this.obtenerPendientesValidacion(rol);

    if (pendientes.length === 0) {
      this.mostrarToast('No hay asignaturas pendientes por validar para este rol en la carrera.');
      return;
    }

    this.rolValidarCarreraPendiente.set(rol);
    this.cantidadValidarCarreraPendiente.set(pendientes.length);
    this.carreraValidarNombre.set(pendientes[0].carreraNombre || this.filtroCarreraCodigo || pendientes[0].carreraCodigo);
    if (rol === 'VICERRECTOR_INSTITUCIONAL') {
      const alteradas = pendientes.filter(r =>
        r.materiaHabilitada !== false && (r.estadoFinal || r.estadoDefinitivo) === 'NO_RATIFICADO'
      );
      this.materiasAlteradasValidarCarrera.set(alteradas);
    } else {
      this.materiasAlteradasValidarCarrera.set([]);
    }
    this.modalValidarCarreraVisible.set(true);
  }

  public cerrarModalValidarCarrera(): void {
    this.modalValidarCarreraVisible.set(false);
    this.rolValidarCarreraPendiente.set(null);
    this.cantidadValidarCarreraPendiente.set(0);
    this.carreraValidarNombre.set('');
    this.materiasAlteradasValidarCarrera.set([]);
  }

  public ejecutarValidarTodaLaCarrera(): void {
    const rol = this.rolValidarCarreraPendiente();
    if (!rol) return;

    const pendientes = this.obtenerPendientesValidacion(rol);

    if (pendientes.length === 0) {
      this.cerrarModalValidarCarrera();
      this.mostrarToast('No hay asignaturas pendientes por validar para este rol en la carrera.');
      return;
    }

    const gestion = this.storage.gestionActiva();
    const sedeCodigo = this.filtroSedeCodigo || pendientes[0].sedeCodigo;
    const carreraCodigo = this.filtroCarreraCodigo || pendientes[0].carreraCodigo;

    this.validandoCarrera.set(true);
    this.evaluacionService.validarCarreraMasivo({
      gestion,
      sedeCodigo,
      carreraCodigo,
      nivelRol: rol,
      items: pendientes.map(p => ({
        materiaCodigo: p.materiaCodigo,
        materiaNombre: p.materiaNombre,
        grupoCodigo: p.grupoCodigo || '',
        docenteCi: p.docenteCi || '',
        docenteNombre: p.docenteNombre || '',
        semestre: p.semestre,
        syllabusCourseId: p.syllabusCourseId,
        tipoGrupo: p.tipoGrupo,
        pasarAAcefala: rol === 'VICERRECTOR_INSTITUCIONAL'
          && p.materiaHabilitada !== false
          && (p.estadoFinal || p.estadoDefinitivo) === 'NO_RATIFICADO'
      }))
    }).subscribe({
      next: res => {
        this.validandoCarrera.set(false);
        this.cerrarModalValidarCarrera();
        const acefalasMsg = res?.acefalasGeneradas && res.acefalasGeneradas > 0
          ? ` (${res.acefalasGeneradas} pasaron a ACÉFALA)`
          : '';
        this.mostrarToast(`Se validaron ${res?.validados ?? pendientes.length} asignaturas de la carrera (${rol.replace('_', ' ')})${acefalasMsg}.`);
        this.cargarRatificaciones();
      },
      error: err => {
        this.validandoCarrera.set(false);
        this.mostrarToast(err?.error?.message || 'Error al validar masivamente la carrera.');
      }
    });
  }

  public verAdjuntoValidacionActual(): void {
    if (this.archivoPdfSeleccionado) {
      const blobUrl = URL.createObjectURL(this.archivoPdfSeleccionado);
      window.open(blobUrl, '_blank');
      return;
    }
    const url = this.urlArchivoPdf();
    if (url) {
      window.open(url, '_blank');
      return;
    }
    const nombre = this.nombreArchivoPdf();
    if (nombre) {
      this.descargarAdjuntoValidacion(nombre);
    }
  }

  public descargarAdjuntoValidacion(archivoNombre: string): void {
    if (!archivoNombre) return;
    window.open(this.evaluacionService.obtenerAdjuntoValidacionUrl(archivoNombre), '_blank');
  }

  public abrirUrlPdf(url?: string | null): void {
    if (!url) return;
    window.open(url, '_blank');
  }

  // =========================================================================
  // ASIGNACIÓN DE ACEFALÍA / CREACIÓN DE GRUPO / REASIGNAR POR EL DIRECTOR
  // =========================================================================

  public materiasDisponiblesParaReasignacion = computed<DocenteRatificacionMateria[]>(() => {
    const item = this.itemAcefaliaSeleccionado();
    if (!item) return [];
    const map = new Map<string, DocenteRatificacionMateria>();
    for (const r of this.ratificaciones()) {
      if ((r.sedeCodigo || '').toUpperCase() !== (item.sedeCodigo || '').toUpperCase() ||
          (r.carreraCodigo || '').toUpperCase() !== (item.carreraCodigo || '').toUpperCase()) {
        continue;
      }
      if (r.materiaHabilitada === false) {
        continue;
      }
      const key = (r.materiaCodigo || '').toUpperCase();
      const existente = map.get(key);
      if (!existente || (r.acefala && !existente.acefala)) {
        map.set(key, r);
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (Boolean(a.acefala) !== Boolean(b.acefala)) {
        return a.acefala ? -1 : 1;
      }
      return (a.materiaNombre || '').localeCompare(b.materiaNombre || '', 'es', { sensitivity: 'base' });
    });
  });

  public toggleProyeccionMateria(r: DocenteRatificacionMateria): void {
    const nuevoEstado = r.materiaHabilitada === false;

    // Regla obligatoria: si se intenta deshabilitar un grupo/materia con docente sin reasignar ni observación previa,
    // exigir primero la observación antes de persistir la deshabilitación.
    if (!nuevoEstado && !r.acefala && !r.reasignadaAotraMateria && r.validacionDirectorCarrera?.estado !== 'OBSERVADO') {
      this.pendienteDeshabilitarProyeccion.set(r);
      this.abrirModalObservacion(r, 'DIRECTOR_CARRERA', 'OBSERVADO');
      return;
    }

    this.ejecutarToggleProyeccionMateria(r, nuevoEstado);
  }

  private ejecutarToggleProyeccionMateria(r: DocenteRatificacionMateria, nuevoEstado: boolean): void {
    const gestion = r.gestion || this.storage.gestionActiva();
    const grupoCodigo = r.grupoCodigo && r.grupoCodigo !== 'SIN_GRUPO' ? r.grupoCodigo : '';
    const etiquetaGrupo = grupoCodigo ? ` (${grupoCodigo})` : '';

    this.evaluacionService.toggleMateriaProyeccion({
      gestion,
      sedeCodigo: r.sedeCodigo,
      carreraCodigo: r.carreraCodigo,
      materiaCodigo: r.materiaCodigo,
      grupoCodigo,
      materiaNombre: r.materiaNombre,
      habilitada: nuevoEstado
    }).subscribe({
      next: () => {
        this.mostrarToast(
          nuevoEstado
            ? `Grupo/Materia ${r.materiaCodigo}${etiquetaGrupo} habilitado para la proyección.`
            : `Grupo/Materia ${r.materiaCodigo}${etiquetaGrupo} deshabilitado en proyección.`
        );
        this.cargarRatificaciones();
      },
      error: err => {
        this.mostrarToast(err?.error?.message || 'Error al actualizar estado de proyección de la materia.');
      }
    });
  }

  public grupoDuplicadoInfo = computed<DocenteRatificacionMateria | null>(() => {
    if (!this.modalAcefaliaVisible()) return null;
    const item = this.itemAcefaliaSeleccionado();
    const codigo = this.formCodigoGrupo().trim().toUpperCase();
    if (!item || !codigo) return null;

    const targetMateriaCod = this.modalModoAccion() === 'REASIGNAR'
      ? this.formDestinoMateriaCodigo().trim().toUpperCase()
      : (item.materiaCodigo || '').toUpperCase();

    if (!targetMateriaCod) return null;

    return this.ratificaciones().find(r =>
      !r.acefala &&
      (r.sedeCodigo || '').toUpperCase() === (item.sedeCodigo || '').toUpperCase() &&
      (r.carreraCodigo || '').toUpperCase() === (item.carreraCodigo || '').toUpperCase() &&
      (r.materiaCodigo || '').toUpperCase() === targetMateriaCod &&
      (r.grupoCodigo || '').toUpperCase() === codigo
    ) || null;
  });

  private sugerirSiguienteCodigoGrupoParaCodigo(sedeCod: string, carCod: string, matCod: string, tipo: string): string {
    const prefijo = `${tipo.toUpperCase()}-`;
    let maxNum = 0;
    for (const r of this.ratificaciones()) {
      if (!r.acefala &&
          (r.sedeCodigo || '').toUpperCase() === sedeCod.toUpperCase() &&
          (r.carreraCodigo || '').toUpperCase() === carCod.toUpperCase() &&
          (r.materiaCodigo || '').toUpperCase() === matCod.toUpperCase()) {
        const cod = (r.grupoCodigo || '').toUpperCase();
        if (cod.startsWith(prefijo)) {
          const num = parseInt(cod.substring(prefijo.length), 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        }
      }
    }
    return `${prefijo}${String(maxNum + 1).padStart(2, '0')}`;
  }

  private sugerirSiguienteCodigoGrupo(item: DocenteRatificacionMateria, tipo: string): string {
    return this.sugerirSiguienteCodigoGrupoParaCodigo(item.sedeCodigo || '', item.carreraCodigo || '', item.materiaCodigo || '', tipo);
  }

  public abrirModalAsignarAcefalia(r: DocenteRatificacionMateria): void {
    this.itemAcefaliaSeleccionado.set(r);
    this.modalModoAccion.set('ACEFALIA');
    this.formCrearSinDocente.set(false);
    this.formDestinoMateriaCodigo.set('');
    const tipo = r.tipoGrupo && r.tipoGrupo !== 'SIN_GRUPO' ? r.tipoGrupo : 'TA';
    this.formTipoGrupo.set(tipo);
    const grupo = (!r.grupoCodigo || r.grupoCodigo === 'SIN_GRUPO')
      ? this.sugerirSiguienteCodigoGrupo(r, tipo)
      : r.grupoCodigo;
    this.formCodigoGrupo.set(grupo);
    this.formEsGrupoNuevo.set(false);
    this.formDocenteCi.set('');
    this.formDocenteNombre.set('');
    this.busquedaDocenteModal.set('');
    this.docentesSugeridos.set([]);
    this.modalAcefaliaVisible.set(true);
    this.buscarDocentesParaModal('');
  }

  public abrirModalCrearGrupo(r: DocenteRatificacionMateria): void {
    this.itemAcefaliaSeleccionado.set(r);
    this.modalModoAccion.set('NUEVO_GRUPO');
    this.formCrearSinDocente.set(false);
    this.formDestinoMateriaCodigo.set('');
    this.formTipoGrupo.set('TA');
    this.formCodigoGrupo.set(this.sugerirSiguienteCodigoGrupo(r, 'TA'));
    this.formEsGrupoNuevo.set(true);
    if (r.docenteCi && r.docenteCi !== 'SIN_DOCENTE') {
      this.formDocenteCi.set(r.docenteCi);
    } else {
      this.formDocenteCi.set('');
    }
    if (r.docenteNombre && r.docenteNombre !== 'SIN DOCENTE ASIGNADO') {
      this.formDocenteNombre.set(r.docenteNombre);
    } else {
      this.formDocenteNombre.set('');
    }
    this.busquedaDocenteModal.set('');
    this.docentesSugeridos.set([]);
    this.modalAcefaliaVisible.set(true);
  }

  public abrirModalReasignarDocente(r: DocenteRatificacionMateria): void {
    this.itemAcefaliaSeleccionado.set(r);
    this.modalModoAccion.set('REASIGNAR');
    this.formCrearSinDocente.set(false);
    this.formDestinoMateriaCodigo.set('');
    this.busquedaMateriaDestino.set('');
    this.formTipoGrupo.set('TA');
    this.formCodigoGrupo.set('TA-01');
    this.formEsGrupoNuevo.set(false);
    this.formDocenteCi.set(r.docenteCi || '');
    this.formDocenteNombre.set(r.docenteNombre || '');
    this.busquedaDocenteModal.set('');
    this.docentesSugeridos.set([]);
    this.modalAcefaliaVisible.set(true);
  }

  public materiasDestinoFiltradas = computed<DocenteRatificacionMateria[]>(() => {
    const base = this.materiasDisponiblesParaReasignacion();
    const q = this.busquedaMateriaDestino().trim().toLowerCase();
    if (!q) return base;
    return base.filter(m =>
      (m.materiaCodigo || '').toLowerCase().includes(q) ||
      (m.materiaNombre || '').toLowerCase().includes(q) ||
      (m.semestre ? `sem ${m.semestre} semestre ${m.semestre}`.includes(q) : false)
    );
  });

  public onSeleccionarMateriaDestino(matCod: string): void {
    this.formDestinoMateriaCodigo.set(matCod);
    const item = this.itemAcefaliaSeleccionado();
    if (item && matCod) {
      this.formCodigoGrupo.set(
        this.sugerirSiguienteCodigoGrupoParaCodigo(item.sedeCodigo || '', item.carreraCodigo || '', matCod, this.formTipoGrupo())
      );
    }
  }

  public onCambiarTipoGrupo(nuevoTipo: string): void {
    this.formTipoGrupo.set(nuevoTipo);
    const item = this.itemAcefaliaSeleccionado();
    if (item) {
      const targetCod = this.modalModoAccion() === 'REASIGNAR'
        ? this.formDestinoMateriaCodigo()
        : item.materiaCodigo;
      if (targetCod) {
        this.formCodigoGrupo.set(
          this.sugerirSiguienteCodigoGrupoParaCodigo(item.sedeCodigo || '', item.carreraCodigo || '', targetCod, nuevoTipo)
        );
        return;
      }
    }
    const actual = this.formCodigoGrupo().trim().toUpperCase();
    const matchNum = actual.match(/^[A-Z]{2}-(\d{1,2})$/);
    if (matchNum) {
      const numPadded = matchNum[1].padStart(2, '0');
      this.formCodigoGrupo.set(`${nuevoTipo}-${numPadded}`);
    } else {
      this.formCodigoGrupo.set(`${nuevoTipo}-01`);
    }
  }

  public onCodigoGrupoInput(valor: string): void {
    this.formCodigoGrupo.set((valor || '').toUpperCase().replace(/\s+/g, ''));
  }

  public normalizarCodigoGrupo(): void {
    const tipo = this.formTipoGrupo();
    const raw = this.formCodigoGrupo().trim().toUpperCase();
    if (!raw) {
      this.formCodigoGrupo.set(`${tipo}-01`);
      return;
    }
    const soloNumero = raw.match(/^(\d{1,2})$/);
    if (soloNumero) {
      this.formCodigoGrupo.set(`${tipo}-${soloNumero[1].padStart(2, '0')}`);
      return;
    }
    const conPrefijo = raw.match(/^([A-Z]{2})-?(\d{1,2})$/);
    if (conPrefijo) {
      this.formCodigoGrupo.set(`${tipo}-${conPrefijo[2].padStart(2, '0')}`);
    }
  }

  public codigoGrupoValido(): boolean {
    const tipo = this.formTipoGrupo();
    const codigo = this.formCodigoGrupo().trim().toUpperCase();
    const regex = new RegExp(`^${tipo}-(0[1-9]|[1-9]\\d)$`);
    return regex.test(codigo);
  }

  public onBuscarDocenteModal(texto: string): void {
    this.busquedaDocenteModal.set(texto);
    clearTimeout(this._buscarDocentesDebounce);
    this._buscarDocentesDebounce = setTimeout(() => {
      this.buscarDocentesParaModal(texto);
    }, 250);
  }

  public buscarDocentesParaModal(q: string): void {
    this.cargandoDocentesSugeridos.set(true);
    this.evaluacionService.buscarDocentes(q).subscribe({
      next: lista => {
        this.cargandoDocentesSugeridos.set(false);
        this.docentesSugeridos.set(lista || []);
      },
      error: () => {
        this.cargandoDocentesSugeridos.set(false);
        const query = q.trim().toLowerCase();
        const docs: DocenteBusqueda[] = this.ratificaciones()
          .filter(r => !r.acefala && !!r.docenteCi && !!r.docenteNombre)
          .filter(r => (r.docenteCi || '').toLowerCase().includes(query) || (r.docenteNombre || '').toLowerCase().includes(query))
          .map(r => ({ ci: r.docenteCi!, nombreCompleto: r.docenteNombre || '' }));
        const unicos = Array.from(new Map(docs.map(d => [d.ci, d])).values());
        this.docentesSugeridos.set(unicos);
      }
    });
  }

  public seleccionarDocenteSugerido(doc: DocenteBusqueda): void {
    this.formDocenteCi.set(doc.ci);
    this.formDocenteNombre.set(doc.nombreCompleto);
    this.busquedaDocenteModal.set(`${doc.ci} - ${doc.nombreCompleto}`);
    this.docentesSugeridos.set([]);
  }

  public onCiInput(ci: string): void {
    this.formDocenteCi.set(ci);
    const coincidencia = this.docentesSugeridos().find(d => d.ci === ci.trim());
    if (coincidencia) {
      this.formDocenteNombre.set(coincidencia.nombreCompleto);
    } else if (ci.trim().length >= 5) {
      this.evaluacionService.buscarDocentes(ci.trim()).subscribe({
        next: res => {
          const exacto = res.find(d => d.ci === ci.trim());
          if (exacto) {
            this.formDocenteNombre.set(exacto.nombreCompleto);
          }
        }
      });
    }
  }

  public cerrarModalAcefalia(): void {
    this.modalAcefaliaVisible.set(false);
    this.itemAcefaliaSeleccionado.set(null);
    this.formCrearSinDocente.set(false);
    this.formDocenteCi.set('');
    this.formDocenteNombre.set('');
    this.busquedaDocenteModal.set('');
    this.docentesSugeridos.set([]);
  }

  public guardarAsignacionAcefalia(): void {
    const r = this.itemAcefaliaSeleccionado();
    if (!r) return;
    const sinDocente = this.formCrearSinDocente();
    const ci = sinDocente ? '' : this.formDocenteCi().trim();
    const nombre = sinDocente ? 'SIN DOCENTE ASIGNADO' : this.formDocenteNombre().trim();
    const grupo = this.formCodigoGrupo().trim();

    if (!sinDocente && (!ci || !nombre)) {
      this.mostrarToast('Debe ingresar el C.I. y el Nombre del docente a asignar.');
      return;
    }
    if (!grupo) {
      this.mostrarToast('Debe especificar el código de grupo (ej: TA-01, PS-01).');
      return;
    }

    const esReasigMat = this.modalModoAccion() === 'REASIGNAR';
    let targetMatCod = r.materiaCodigo;
    let targetMatNom = r.materiaNombre;
    let targetSem = r.semestre;
    let targetSyllabus = r.syllabusCourseId;

    if (esReasigMat) {
      const destCod = this.formDestinoMateriaCodigo().trim();
      const destObj = this.materiasDisponiblesParaReasignacion().find(m => m.materiaCodigo === destCod);
      if (!destObj) {
        this.mostrarToast('Debe seleccionar la nueva materia destino.');
        return;
      }
      targetMatCod = destObj.materiaCodigo;
      targetMatNom = destObj.materiaNombre;
      targetSem = destObj.semestre;
      targetSyllabus = destObj.syllabusCourseId;
      if (targetMatCod.toUpperCase() === (r.materiaCodigo || '').toUpperCase()
          && grupo.toUpperCase() === (r.grupoCodigo || '').toUpperCase()) {
        this.mostrarToast('No puede reasignar al mismo grupo origen. Seleccione o ingrese un grupo diferente.');
        return;
      }
    }

    this.guardandoAsignacionAcefalia.set(true);
    const req: AsignarDocenteAcefaliaRequest = {
      gestion: r.gestion || this.storage.gestionActiva(),
      sedeCodigo: r.sedeCodigo,
      carreraCodigo: r.carreraCodigo,
      materiaCodigo: targetMatCod,
      materiaNombre: targetMatNom,
      semestre: targetSem,
      syllabusCourseId: targetSyllabus,
      grupoCodigo: grupo,
      tipoGrupo: this.formTipoGrupo(),
      docenteCi: ci,
      docenteNombre: nombre,
      esGrupoNuevo: this.formEsGrupoNuevo(),
      esReasignacionMateria: esReasigMat,
      origenMateriaCodigo: esReasigMat ? r.materiaCodigo : undefined,
      origenMateriaNombre: esReasigMat ? r.materiaNombre : undefined,
      origenGrupoCodigo: esReasigMat ? (r.grupoCodigo || '') : undefined,
      notaDirectorArrastrada: esReasigMat ? (r.notaDirector50 ?? null) : null,
      notaEstudiantesArrastrada: esReasigMat ? (r.notaEstudiantes50 ?? null) : null,
      notaFinalArrastrada: esReasigMat ? (r.notaFinal100 ?? null) : null,
      estadoRatificacionArrastrado: esReasigMat ? (r.estadoFinal || r.estadoDefinitivo || 'RATIFICADO') : undefined
    };

    this.evaluacionService.asignarDocenteAcefalia(req).subscribe({
      next: () => {
        this.guardandoAsignacionAcefalia.set(false);
        this.cerrarModalAcefalia();
        this.mostrarToast(
          sinDocente
            ? `Grupo acéfalo ${grupo} creado correctamente en ${targetMatCod}.`
            : (esReasigMat
                ? 'Materia reasignada con éxito manteniendo la evaluación y ratificación del docente.'
                : 'Docente asignado con éxito a la materia.')
        );
        this.cargarRatificaciones();
      },
      error: err => {
        this.guardandoAsignacionAcefalia.set(false);
        this.mostrarToast(err?.error?.message || 'Error al asignar docente a la materia.');
      }
    });
  }

  public confirmarEliminarAsignacionDirector(r: DocenteRatificacionMateria): void {
    this.itemEliminarAsignacion.set(r);
    this.modalEliminarAsignacionVisible.set(true);
  }

  public cerrarModalEliminarAsignacion(): void {
    this.modalEliminarAsignacionVisible.set(false);
    this.itemEliminarAsignacion.set(null);
  }

  public ejecutarEliminarAsignacionDirector(): void {
    const r = this.itemEliminarAsignacion();
    if (!r) return;

    const esReasignado = r.estadoDefinitivo === 'REASIGNADO';
    const gestion = r.gestion || this.storage.gestionActiva();
    this.eliminandoAsignacion.set(true);

    this.evaluacionService.eliminarAsignacionDirector(
      gestion,
      r.sedeCodigo,
      r.carreraCodigo,
      r.materiaCodigo,
      r.grupoCodigo || ''
    ).subscribe({
      next: () => {
        this.eliminandoAsignacion.set(false);
        this.cerrarModalEliminarAsignacion();
        this.mostrarToast(esReasignado ? 'Reasignación revertida al docente original.' : 'Grupo eliminado correctamente.');
        this.cargarRatificaciones();
      },
      error: err => {
        this.eliminandoAsignacion.set(false);
        this.mostrarToast(err?.error?.message || 'Error al eliminar el grupo o asignación.');
      }
    });
  }

  // =========================================================================
  // PARTES OFICIALES PARA TALENTO HUMANO (RATIFICADOS, OBSERVADOS, ACÉFALAS)
  // =========================================================================

  public descargarParteTalento(tipo: 'RATIFICADOS' | 'OBSERVADOS' | 'ACEFALIAS', formato: 'EXCEL' | 'PDF' = 'EXCEL'): void {
    let lista = this.ratificaciones();
    let tituloParte = '';
    let archivoNombre = '';

    if (tipo === 'RATIFICADOS') {
      lista = lista.filter(r => !r.acefala && (r.estadoFinal || r.estadoDefinitivo) === 'RATIFICADO');
      tituloParte = 'PARTE OFICIAL DE TALENTO HUMANO: DOCENTES RATIFICADOS';
      archivoNombre = `parte_talento_humano_ratificados_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}`;
    } else if (tipo === 'OBSERVADOS') {
      lista = lista.filter(r =>
        r.validacionDirectorCarrera?.estado === 'OBSERVADO' ||
        r.validacionDirectorAcademico?.estado === 'OBSERVADO' ||
        r.validacionVicerrectorado?.estado === 'OBSERVADO' ||
        (r.estadoFinal || r.estadoDefinitivo) === 'NO_RATIFICADO'
      );
      tituloParte = 'PARTE OFICIAL DE TALENTO HUMANO: DOCENTES REASIGNADOS Y OBSERVADOS';
      archivoNombre = `parte_talento_humano_observados_reasignados_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}`;
    } else if (tipo === 'ACEFALIAS') {
      lista = lista.filter(r => Boolean(r.acefala));
      tituloParte = 'PARTE OFICIAL DE TALENTO HUMANO: MATERIAS ACÉFALAS (VACANTES)';
      archivoNombre = `parte_talento_humano_materias_acefalas_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}`;
    }

    if (lista.length === 0) {
      this.mostrarToast(`No se encontraron registros para el ${tituloParte.toLowerCase()}.`);
      return;
    }

    if (formato === 'EXCEL') {
      const headers = [
        'Gestión',
        'Sede',
        'Carrera',
        'Semestre',
        'Código Materia',
        'Asignatura',
        'Grupo',
        'Tipo Grupo',
        'Docente CI',
        'Docente',
        'Total Materias Asignadas',
        'Tiene Sobrecarga',
        'Nota Director (50)',
        'Nota Estudiantes (50)',
        'Nota Final (100)',
        'Estado Ratificación',
        'Val. Dir. Carrera',
        'Obs. Dir. Carrera',
        'Val. Dir. Académico',
        'Obs. Dir. Académico',
        'Val. Vicerrectorado',
        'Obs. Vicerrectorado',
        'Es Acéfala'
      ];

      const rows = lista.map(r => [
        `"${r.gestion || this.storage.gestionActiva()}"`,
        `"${r.sedeCodigo || ''}"`,
        `"${r.carreraNombre || r.carreraCodigo || ''}"`,
        r.semestre !== undefined && r.semestre !== null ? r.semestre : '',
        `"${r.materiaCodigo || ''}"`,
        `"${r.materiaNombre || ''}"`,
        `"${r.grupoCodigo || ''}"`,
        `"${r.tipoGrupo || ''}"`,
        `"${r.docenteCi || ''}"`,
        `"${r.docenteNombre || ''}"`,
        r.totalAsignaturasDocente || 0,
        r.tieneSobrecarga ? 'SÍ' : 'NO',
        r.notaDirector50 !== undefined && r.notaDirector50 !== null ? r.notaDirector50 : '',
        r.notaEstudiantes50 !== undefined && r.notaEstudiantes50 !== null ? r.notaEstudiantes50 : '',
        r.notaFinal100 !== undefined && r.notaFinal100 !== null ? r.notaFinal100 : '',
        `"${r.estadoFinal || r.estadoDefinitivo || ''}"`,
        `"${r.validacionDirectorCarrera?.estado || 'PENDIENTE'}"`,
        `"${(r.validacionDirectorCarrera?.observacion || '').replace(/"/g, '""')}"`,
        `"${r.validacionDirectorAcademico?.estado || 'PENDIENTE'}"`,
        `"${(r.validacionDirectorAcademico?.observacion || '').replace(/"/g, '""')}"`,
        `"${r.validacionVicerrectorado?.estado || 'PENDIENTE'}"`,
        `"${(r.validacionVicerrectorado?.observacion || '').replace(/"/g, '""')}"`,
        r.acefala ? 'SÍ' : 'NO'
      ]);

      const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${archivoNombre}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      this.mostrarToast(`${tituloParte} exportado con éxito.`);
    }
  }

  public cambiarACumplimiento(): void {
    this.vistaActiva.set('cumplimiento');
    this.cargarCumplimiento();
  }

  public cambiarAFirmantes(): void {
    this.vistaActiva.set('firmantes');
    this.cargarFirmantesConfiguracion();
  }

  public cargarFirmantesConfiguracion(): void {
    this.cargandoFirmantes.set(true);
    this.evaluacionService.listarFirmantes().subscribe({
      next: lista => {
        const normalizada = (lista || []).map(f => {
          const t = (f.tituloFirma || '').toLowerCase();
          let titulo = 'Dirección Académica';
          let orden = 1;
          if (t.includes('talento')) {
            titulo = 'Talento Humano';
            orden = 3;
          } else if (t.includes('vicerrectorado') || t.includes('institucional')) {
            titulo = 'Vicerrectorado Institucional';
            orden = 2;
          } else if (f.esSoloVisual || f.rolCodigo === 'TALENTO_HUMANO') {
            titulo = 'Talento Humano';
            orden = 3;
          }
          return { ...f, tituloFirma: titulo, ordenFirma: orden };
        });
        this.firmantesConfiguracion.set(normalizada);
        this.cargandoFirmantes.set(false);
      },
      error: () => {
        this.cargandoFirmantes.set(false);
        this.mostrarToast('No se pudo cargar la configuración de firmantes.');
      }
    });
  }

  public onCambiarTituloFirma(f: FirmanteConfiguracion, titulo: string): void {
    f.tituloFirma = titulo;
    if (titulo === 'Dirección Académica') f.ordenFirma = 1;
    else if (titulo === 'Vicerrectorado Institucional') f.ordenFirma = 2;
    else if (titulo === 'Talento Humano') f.ordenFirma = 3;
  }

  public guardarFirmante(f: FirmanteConfiguracion): void {
    this.onCambiarTituloFirma(f, f.tituloFirma || 'Dirección Académica');
    this.guardandoFirmanteId.set(f.usuarioId);
    this.evaluacionService.actualizarFirmante(f.usuarioId, {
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
        this.mostrarToast(`Configuración de firma guardada para ${f.nombreCompleto}.`);
      },
      error: () => {
        this.guardandoFirmanteId.set(null);
        this.mostrarToast('Error al actualizar la configuración del firmante.');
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

  public cargarCumplimiento(): void {
    this.cargandoCumplimientos.set(true);
    const gestion = this.storage.gestionActiva();
    const sede = this.filtroSedeCodigo || undefined;
    const carrera = this.filtroCarreraCodigo || undefined;
    this.evaluacionService.listarCumplimiento(gestion, sede, carrera).subscribe({
      next: lista => {
        this.cumplimientos.set(lista || []);
        this.cargandoCumplimientos.set(false);
      },
      error: err => {
        console.warn('Error al cargar reporte de cumplimiento:', err);
        this.cargandoCumplimientos.set(false);
        this.mostrarToast('No se pudo cargar el reporte de cumplimiento.');
      }
    });
  }

  public descargarReporteCumplimientoExcel(): void {
    const lista = this.cumplimientosFiltrados();
    if (lista.length === 0) {
      this.mostrarToast('No hay datos para exportar.');
      return;
    }
    const headers = [
      'Gestión',
      'Sede',
      'Carrera',
      'Código Materia',
      'Materia',
      'Grupo',
      'Total Materias Asignadas',
      'Materias Evaluadas Director',
      '% Cumplimiento Director',
      'Total Estudiantes Matriculados',
      'Estudiantes Evaluaron',
      '% Cumplimiento Estudiantes'
    ];
    const rows = lista.map(c => [
      `"${c.gestion || ''}"`,
      `"${c.sedeNombre || c.sedeCodigo || ''}"`,
      `"${c.carreraNombre || c.carreraCodigo || ''}"`,
      `"${c.materiaCodigo || ''}"`,
      `"${c.materiaNombre || ''}"`,
      `"${c.grupoCodigo || ''}"`,
      c.totalMateriasAsignadas || 0,
      c.materiasEvaluadasDirector || 0,
      `${c.porcentajeCumplimientoDirector || 0}%`,
      c.totalEstudiantesMatriculados || 0,
      c.totalEstudiantesEvaluaron || 0,
      `${c.porcentajeCumplimientoEstudiantes || 0}%`
    ]);
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_cumplimiento_evaluacion_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.mostrarToast('Reporte de cumplimiento descargado.');
  }

  public descargarReporteCumplimientoPdf(): void {
    const lista = this.cumplimientosFiltrados();
    if (lista.length === 0) {
      this.mostrarToast('No hay datos para generar el PDF.');
      return;
    }
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 215.9;
    const pageHeight = 279.4;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;
    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 247, g: 249, b: 252 };
    const border = { r: 215, g: 222, b: 232 };

    const fechaStr = new Date().toLocaleDateString('es-ES', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const dibujarCabecera = (pagActual: number) => {
      try {
        pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8.5, 36, 8.1);
      } catch (e) {
        console.warn('Logo error', e);
      }
      const textStartX = margin + 40;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 11);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA)', textStartX, 14.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text('REPORTE OFICIAL DE CUMPLIMIENTO DE EVALUACIÓN DOCENTE', textStartX, 19);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`Emisión: ${fechaStr}`, pageWidth - margin, 11, { align: 'right' });
      pdf.text(`Gestión: ${this.storage.gestionActiva()}`, pageWidth - margin, 15, { align: 'right' });
      pdf.text(`Página ${pagActual}`, pageWidth - margin, 19, { align: 'right' });

      pdf.setDrawColor(purple.r, purple.g, purple.b);
      pdf.setLineWidth(0.5);
      pdf.line(margin, 23, pageWidth - margin, 23);
    };

    const dibujarCabeceraTabla = (currY: number): number => {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.2);
      pdf.rect(margin, currY, contentWidth, 7, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);

      pdf.text('#', margin + 3, currY + 4.5);
      pdf.text('SEDE', margin + 10, currY + 4.5);
      pdf.text('CARRERA', margin + 25, currY + 4.5);
      pdf.text('ASIGNATURA (CÓDIGO - GRUPO)', margin + 75, currY + 4.5);
      pdf.text('AVANCE DIRECTOR', margin + 130, currY + 4.5);
      pdf.text('AVANCE ESTUDIANTES', margin + 160, currY + 4.5);

      return currY + 7;
    };

    let paginaActual = 1;
    dibujarCabecera(paginaActual);
    let y = 30;
    y = dibujarCabeceraTabla(y);

    lista.forEach((item, index) => {
      const rowHeight = 7;
      if (y + rowHeight > pageHeight - 20) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        y = 30;
        y = dibujarCabeceraTabla(y);
      }

      if (index % 2 === 1) {
        pdf.setFillColor(252, 253, 255);
        pdf.rect(margin, y, contentWidth, rowHeight, 'F');
      }

      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.1);
      pdf.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(String(index + 1), margin + 3, y + 4.5);
      pdf.text(item.sedeCodigo || '—', margin + 10, y + 4.5);

      const carNom = (item.carreraNombre || item.carreraCodigo || '').slice(0, 26);
      pdf.text(carNom, margin + 25, y + 4.5);

      const matNom = item.materiaCodigo ? `${(item.materiaNombre || '').slice(0, 26)} (${item.materiaCodigo}-${item.grupoCodigo || '1'})` : 'Todas';
      pdf.text(matNom, margin + 75, y + 4.5);

      pdf.setFont('helvetica', 'bold');
      pdf.text(`${item.porcentajeCumplimientoDirector || 0}% (${item.materiasEvaluadasDirector || 0}/${item.totalMateriasAsignadas || 0})`, margin + 130, y + 4.5);
      pdf.text(`${item.porcentajeCumplimientoEstudiantes || 0}% (${item.totalEstudiantesEvaluaron || 0}/${item.totalEstudiantesMatriculados || 0})`, margin + 160, y + 4.5);

      y += rowHeight;
    });

    pdf.save(`reporte_cumplimiento_evaluacion_${this.storage.gestionActiva()}_${new Date().toISOString().slice(0, 10)}.pdf`);
    this.mostrarToast('Reporte PDF de cumplimiento generado.');
  }

  public cambiarASemestres(): void {
    this.vistaActiva.set('semestres');
    if (this.filtroSedeCodigo && this.filtroCarreraCodigo) {
      this.cargarEstadosSemestres(this.filtroSedeCodigo, this.filtroCarreraCodigo);
    }
  }

  public cargarEstadosSemestres(sede: string, carrera: string): void {
    this.cargandoSemestres.set(true);
    this.evaluacionService.listarEstadosSemestres(sede, carrera, this.storage.gestionActiva()).subscribe({
      next: lista => {
        this.semestresEstado.set(lista || []);
        this.cargandoSemestres.set(false);
        this._iniciarTemporizadorSemestres();
      },
      error: err => {
        console.warn('Error cargando estados de semestres:', err);
        this.cargandoSemestres.set(false);
      }
    });
  }

  public toggleSeleccionSemestre(semestre: number): void {
    const set = new Set(this.semestresSeleccionados());
    if (set.has(semestre)) {
      set.delete(semestre);
    } else {
      set.add(semestre);
    }
    this.semestresSeleccionados.set(set);
  }

  public seleccionarTodosSemestres(): void {
    const todos = new Set(this.semestresEstado().map(s => s.semestre));
    this.semestresSeleccionados.set(todos);
  }

  public deseleccionarTodosSemestres(): void {
    this.semestresSeleccionados.set(new Set());
  }

  public habilitarSemestresSeleccionados(): void {
    if (!this.puedeOperar()) {
      this.mostrarToast('El rol Vicerrector cuenta con permisos de supervisión. La habilitación es operativa de Dirección.');
      return;
    }
    const semestres = Array.from(this.semestresSeleccionados());
    if (semestres.length === 0) {
      this.mostrarToast('Por favor selecciona al menos un semestre.');
      return;
    }
    this.guardandoHabilitacion.set(true);
    const req: HabilitarSemestresRequest = {
      sedeCodigo: this.filtroSedeCodigo,
      carreraCodigo: this.filtroCarreraCodigo,
      gestion: this.storage.gestionActiva(),
      semestres: semestres,
      duracionMinutos: 90
    };
    this.evaluacionService.habilitarSemestres(req).subscribe({
      next: res => {
        this.guardandoHabilitacion.set(false);
        this.semestresSeleccionados.set(new Set());
        this.mostrarToast(`¡Habilitados ${res.length} semestre(s) por 90 minutos con éxito!`);
        this.cargarEstadosSemestres(this.filtroSedeCodigo, this.filtroCarreraCodigo);
      },
      error: err => {
        this.guardandoHabilitacion.set(false);
        this.mostrarToast(err?.error?.message || 'Error al habilitar semestres.');
      }
    });
  }

  public habilitarUnSemestre(semestre: number): void {
    if (!this.puedeOperar()) {
      this.mostrarToast('El rol Vicerrector cuenta con permisos de supervisión.');
      return;
    }
    this.guardandoHabilitacion.set(true);
    const req: HabilitarSemestresRequest = {
      sedeCodigo: this.filtroSedeCodigo,
      carreraCodigo: this.filtroCarreraCodigo,
      gestion: this.storage.gestionActiva(),
      semestres: [semestre],
      duracionMinutos: 90
    };
    this.evaluacionService.habilitarSemestres(req).subscribe({
      next: () => {
        this.guardandoHabilitacion.set(false);
        this.mostrarToast(`Semestre ${semestre}° habilitado por 90 minutos.`);
        this.cargarEstadosSemestres(this.filtroSedeCodigo, this.filtroCarreraCodigo);
      },
      error: err => {
        this.guardandoHabilitacion.set(false);
        this.mostrarToast(err?.error?.message || 'Error al habilitar semestre.');
      }
    });
  }

  public deshabilitarSemestre(semestre: number): void {
    if (!this.puedeOperar()) {
      this.mostrarToast('El rol Vicerrector cuenta con permisos de supervisión.');
      return;
    }
    this.guardandoHabilitacion.set(true);
    this.evaluacionService.deshabilitarSemestre(this.filtroSedeCodigo, this.filtroCarreraCodigo, semestre, this.storage.gestionActiva()).subscribe({
      next: () => {
        this.guardandoHabilitacion.set(false);
        this.mostrarToast(`Semestre ${semestre}° cerrado anticipadamente.`);
        this.cargarEstadosSemestres(this.filtroSedeCodigo, this.filtroCarreraCodigo);
      },
      error: err => {
        this.guardandoHabilitacion.set(false);
        this.mostrarToast(err?.error?.message || 'Error al cerrar ventana del semestre.');
      }
    });
  }

  public formatearSegundos(segundos?: number): string {
    if (segundos === undefined || segundos === null || segundos <= 0) return '00:00';
    const h = Math.floor(segundos / 3600);
    const m = Math.floor((segundos % 3600) / 60);
    const s = segundos % 60;
    const mm = m < 10 ? '0' + m : m;
    const ss = s < 10 ? '0' + s : s;
    if (h > 0) {
      const hh = h < 10 ? '0' + h : h;
      return `${hh}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
  }

  private _iniciarTemporizadorSemestres(): void {
    this._detenerTemporizadorSemestres();
    this._semestresTimerInterval = setInterval(() => {
      const lista = this.semestresEstado();
      if (!lista || lista.length === 0) return;
      let huboCambios = false;
      for (const sem of lista) {
        if (sem.segundosRestantes !== undefined && sem.segundosRestantes !== null && sem.segundosRestantes > 0) {
          sem.segundosRestantes--;
          if (sem.segundosRestantes <= 0) {
            sem.activo = false;
            huboCambios = true;
          }
        }
      }
      if (huboCambios) {
        this.semestresEstado.set([...lista]);
      }
    }, 1000);
  }

  private _detenerTemporizadorSemestres(): void {
    if (this._semestresTimerInterval) {
      clearInterval(this._semestresTimerInterval);
      this._semestresTimerInterval = null;
    }
  }

  public cambiarAEstudiantes(): void {
    this.vistaActiva.set('estudiantes');
    if (this.filtroSedeCodigo && this.filtroCarreraCodigo) {
      this.cargarAvanceEstudiantes(this.filtroSedeCodigo, this.filtroCarreraCodigo);
    }
  }

  public cargarAvanceEstudiantes(sede: string, carrera: string): void {
    this.cargandoEstudiantes.set(true);
    this.evaluacionService.listarAvanceEstudiantesPorCarrera(sede, carrera, this.storage.gestionActiva()).subscribe({
      next: lista => {
        this.estudiantesAvance.set(lista || []);
        this.cargandoEstudiantes.set(false);
      },
      error: err => {
        console.warn('Error cargando avance estudiantes:', err);
        this.cargandoEstudiantes.set(false);
      }
    });
  }

  public verMateriasEstudiante(est: EstudianteAvanceEvaluacion): void {
    this.estudianteSeleccionado.set(est);
  }

  private cargarSedes(): void {
    this.cargandoSedes.set(true);
    this.gateway.getBranchOffices().subscribe({
      next: sedes => {
        this.sedes.set(sedes || []);
        this.cargandoSedes.set(false);
        const inicial = this.gateway.resolverSedeInicial(sedes);
        if (inicial) {
          this.filtroSedeCodigo = inicial.code;
          this.cargarCarreras(inicial.code);
        }
      },
      error: () => this.cargandoSedes.set(false)
    });
  }

  private cargarCarreras(codigoSede: string): void {
    this.cargandoCarreras.set(true);
    this.gateway.getCareers(codigoSede).subscribe({
      next: carreras => {
        this.carreras.set(carreras || []);
        this.cargandoCarreras.set(false);
        if (carreras && carreras.length > 0) {
          this.filtroCarreraCodigo = carreras[0].careerCode;
          this.recargarPlan();
        }
      },
      error: () => this.cargandoCarreras.set(false)
    });
  }

  private cargarDocentesReales(codigoSede: string, codigoCarrera: string): void {
    this.cargandoDocentes.set(true);
    const sede = this.sedes().find(s => s.code === codigoSede);
    const carrera = this.carreras().find(c => c.careerCode === codigoCarrera);

    const gestion = this.storage.gestionActiva();
    const grupos$ = sede && carrera
      ? this.gateway.getGroups(this.gestionParaSea(), sede.branchOfficeId, carrera.careerId, undefined, sede.code, carrera.careerCode).pipe(
          catchError(() => of([] as GroupItem[]))
        )
      : of([] as GroupItem[]);

    forkJoin({
      cursos: carrera ? this.gateway.getCourses(codigoSede, carrera.careerId).pipe(catchError(() => of([] as Course[]))) : of([] as Course[]),
      grupos: grupos$,
      registros: this.evaluacionService.listarRegistros(gestion, codigoSede, codigoCarrera).pipe(catchError(() => of([] as EvaluacionDocenteRegistro[]))),
      consolidado: this.evaluacionService.listarResumenConsolidado(codigoSede, codigoCarrera, gestion).pipe(catchError(() => of([] as EvaluacionConsolidadaDocenteMateria[]))),
      ratificaciones: this.evaluacionService.listarReporteRatificados(gestion, codigoSede, codigoCarrera).pipe(catchError(() => of([] as DocenteRatificacionMateria[])))
    }).subscribe({
      next: ({ cursos, grupos, registros, consolidado, ratificaciones }) => {
        if (ratificaciones && ratificaciones.length > 0) {
          this.ratificaciones.set(ratificaciones);
        }

        // Mapa de cursos por syllabusCourseId
        const cursosMap = new Map<string, Course>();
        cursos.forEach(c => cursosMap.set(c.syllabusCourseId, c));

        // Mapa de registros de evaluación por clave: DOCENTE_MATERIA
        const regMap = new Map<string, EvaluacionDocenteRegistro>();
        registros.forEach(r => {
          const key = `${r.docenteNombre.trim().toUpperCase()}_${r.materiaCodigo.trim().toUpperCase()}`;
          regMap.set(key, r);
        });

        // Mapa de resumen consolidado por clave: DOCENTE_MATERIA
        const consMap = new Map<string, EvaluacionConsolidadaDocenteMateria>();
        (consolidado || []).forEach(c => {
          const key = `${c.docenteNombre.trim().toUpperCase()}_${c.materiaCodigo.trim().toUpperCase()}`;
          consMap.set(key, c);
        });

        // Mapa de ratificaciones por clave: DOCENTE_MATERIA
        const ratifMap = new Map<string, DocenteRatificacionMateria>();
        (ratificaciones || []).forEach(r => {
          const key = `${r.docenteNombre.trim().toUpperCase()}_${r.materiaCodigo.trim().toUpperCase()}`;
          ratifMap.set(key, r);
        });

        // Agrupación por Docente
        const docentesMap = new Map<string, {
          docenteNombre: string;
          docenteCi?: string;
          materiasMap: Map<string, MateriaDocenteItem>;
        }>();

        grupos.forEach(g => {
          // Filtrar exclusivamente grupos teóricos (TA / T*)
          if (!this.esGrupoTeorico(g)) {
            return;
          }

          const rawDocente = (g.teacherFullName || g.teacherName || '').trim();
          // Ignorar materias sin docente asignado
          if (!rawDocente || rawDocente.toUpperCase() === 'POR DESIGNAR' || rawDocente.toUpperCase().includes('SIN ASIGNAR')) {
            return;
          }

          const docKey = rawDocente.toUpperCase();
          let docEntry = docentesMap.get(docKey);
          if (!docEntry) {
            docEntry = {
              docenteNombre: rawDocente,
              docenteCi: g.teacherIdentityNumber || undefined,
              materiasMap: new Map()
            };
            docentesMap.set(docKey, docEntry);
          } else if (!docEntry.docenteCi && g.teacherIdentityNumber) {
            docEntry.docenteCi = g.teacherIdentityNumber;
          }

          const curso = cursosMap.get(g.syllabusCourseId);
          const matCodigo = curso ? curso.courseCode : g.syllabusCourseId;
          const matNombre = curso ? curso.courseName : 'Materia ' + matCodigo;
          const semestre = curso ? curso.semester : 1;
          const horas = curso ? (curso.theoryHours + curso.practiceHours) : 4;

          const matKey = matCodigo.toUpperCase();
          if (!docEntry.materiasMap.has(matKey)) {
            const regKey = `${docKey}_${matKey}`;
            const reg = regMap.get(regKey);
            const cons = consMap.get(regKey);
            const ratif = ratifMap.get(regKey);

            docEntry.materiasMap.set(matKey, {
              cursoId: g.syllabusCourseId,
              materiaCodigo: matCodigo,
              materiaNombre: matNombre,
              semestre: semestre,
              horas: horas,
              grupoCodigo: g.code,
              tipoClase: g.classType || 'TA',
              registroEvaluacion: reg,
              consolidado: cons,
              ratificacion: ratif
            });
          }
        });

        // Construir arreglo final de DocenteEvaluacionRow
        const rows: DocenteEvaluacionRow[] = Array.from(docentesMap.values()).map(entry => {
          const materiasList = Array.from(entry.materiasMap.values()).sort((a, b) => a.semestre - b.semestre || a.materiaNombre.localeCompare(b.materiaNombre));
          const totalMats = materiasList.length;
          const evaluadas = materiasList.filter(m => !!m.registroEvaluacion).length;
          const pct = totalMats > 0 ? Math.round((evaluadas / totalMats) * 100) : 0;

          // Promedio Director (0-100)
          let promedio: number | null = null;
          if (evaluadas > 0) {
            const sumaPuntos = materiasList.reduce((acc, m) => acc + (m.registroEvaluacion ? Number(m.registroEvaluacion.puntajeTotal) : 0), 0);
            promedio = Math.round((sumaPuntos / evaluadas) * 10) / 10;
          }

          // Métricas Consolidadas (50 Pts Director + 50 Pts Estudiantes)
          let totalMatriculados = 0;
          let totalEvaluaron = 0;
          let sumaConsolidado = 0;
          let sumaDir50 = 0;
          let sumaEst50 = 0;
          let materiasConEvaluacion = 0;

          materiasList.forEach(m => {
            if (m.consolidado) {
              totalMatriculados += m.consolidado.totalEstudiantesMatriculados || 0;
              totalEvaluaron += m.consolidado.totalEstudiantesEvaluaron || 0;
              if (m.consolidado.directorEvaluado || (m.consolidado.totalEstudiantesEvaluaron || 0) > 0) {
                sumaConsolidado += Number(m.consolidado.puntajeFinal100 || 0);
                sumaDir50 += Number(m.consolidado.directorPuntos50 || 0);
                sumaEst50 += Number(m.consolidado.estudiantesPuntos50 || 0);
                materiasConEvaluacion++;
              }
            }
          });

          const promedioConsolidado = materiasConEvaluacion > 0 ? Math.round((sumaConsolidado / materiasConEvaluacion) * 10) / 10 : null;
          const promedioDirector50 = materiasConEvaluacion > 0 ? Math.round((sumaDir50 / materiasConEvaluacion) * 10) / 10 : null;
          const promedioEstudiantes50 = materiasConEvaluacion > 0 ? Math.round((sumaEst50 / materiasConEvaluacion) * 10) / 10 : null;
          const pctParticipacionEstudiantes = totalMatriculados > 0 ? Math.round((totalEvaluaron / totalMatriculados) * 100) : 0;

          return {
            docenteNombre: entry.docenteNombre,
            docenteCi: entry.docenteCi,
            materias: materiasList,
            totalMaterias: totalMats,
            evaluadasCount: evaluadas,
            porcentajeEvaluacion: pct,
            promedioPuntaje: promedio,
            promedioConsolidado: promedioConsolidado,
            promedioDirector50: promedioDirector50,
            promedioEstudiantes50: promedioEstudiantes50,
            totalMatriculadosCarrera: totalMatriculados,
            totalEvaluaronCarrera: totalEvaluaron,
            porcentajeParticipacionEstudiantes: pctParticipacionEstudiantes
          };
        });
        rows.sort((a, b) => a.docenteNombre.localeCompare(b.docenteNombre));
        this.docentesTotales.set(rows);
        this.cargandoDocentes.set(false);
      },
      error: () => this.cargandoDocentes.set(false)
    });
  }

  public agruparMateriasChip(materias: MateriaDocenteItem[]): {
    rep: MateriaDocenteItem;
    grupos: string[];
    gruposEvaluados: string[];
  }[] {
    const map = new Map<string, { rep: MateriaDocenteItem; grupos: Set<string>; gruposEvaluados: Set<string> }>();
    for (const m of materias || []) {
      const key = (m.materiaCodigo || m.materiaNombre || '').toUpperCase();
      const gCod = (m.grupoCodigo || '').trim();
      const existing = map.get(key);
      if (!existing) {
        const grupos = new Set<string>();
        const gruposEvaluados = new Set<string>();
        if (gCod) {
          grupos.add(gCod);
          if (m.registroEvaluacion) gruposEvaluados.add(m.registroEvaluacion.grupoCodigo || gCod);
        }
        map.set(key, { rep: m, grupos, gruposEvaluados });
      } else {
        if (!existing.rep.registroEvaluacion && m.registroEvaluacion) {
          existing.rep = m;
        }
        if (gCod) {
          existing.grupos.add(gCod);
          if (m.registroEvaluacion) existing.gruposEvaluados.add(m.registroEvaluacion.grupoCodigo || gCod);
        }
      }
    }
    return Array.from(map.values()).map(v => ({
      rep: v.rep,
      grupos: Array.from(v.grupos),
      gruposEvaluados: Array.from(v.gruposEvaluados)
    }));
  }

  public alternarExpansionDocente(docenteNombre: string): void {
    const set = new Set(this.docentesExpandidos());
    if (set.has(docenteNombre)) {
      set.delete(docenteNombre);
    } else {
      set.add(docenteNombre);
    }
    this.docentesExpandidos.set(set);
  }

  public docenteExpandido(docenteNombre: string): boolean {
    return this.docentesExpandidos().has(docenteNombre);
  }

  public iniciarEvaluacionMateria(doc: DocenteEvaluacionRow, mat: MateriaDocenteItem): void {
    if (!this.puedeOperar()) {
      this.mostrarToast('El rol Vicerrector cuenta con permisos de supervisión. No puede registrar evaluaciones.');
      return;
    }
    this.evaluandoDocente.set(doc);
    this.evaluandoMateria.set(mat);
    this.respuestasMap = {};
    const hoy = new Date();
    this.formFechaAplicacion = hoy.toISOString().substring(0, 10);
    this.formHoraAplicacion = hoy.toTimeString().substring(0, 5);
    this.formObservaciones = '';

    // Asegurar que siempre se cargue la versión actualmente VIGENTE del instrumento oficial
    this.cargarInstrumentoVigente();

    if (mat.registroEvaluacion) {
      this.evaluacionService.obtenerRegistroPorId(mat.registroEvaluacion.id).subscribe({
        next: fullReg => {
          if (fullReg.respuestas) {
            fullReg.respuestas.forEach(r => {
              this.respuestasMap[r.criterioId] = r.puntuacion;
            });
          }
          if (fullReg.observaciones) this.formObservaciones = fullReg.observaciones;
          if (fullReg.fechaEvaluacion) this.formFechaAplicacion = fullReg.fechaEvaluacion;
          if (fullReg.horaEvaluacion) this.formHoraAplicacion = fullReg.horaEvaluacion;
        }
      });
    }
  }

  public marcarRespuesta(criterioId: string, puntos: number): void {
    this.respuestasMap[criterioId] = puntos;
  }

  public calcularSubtotalSeccion(seccion: any): number {
    if (!seccion || !seccion.criterios) return 0;
    return seccion.criterios.reduce((acc: number, c: any) => acc + (this.respuestasMap[c.id] || 0), 0);
  }

  public cerrarModalEvaluacion(): void {
    this.evaluandoDocente.set(null);
    this.evaluandoMateria.set(null);
    this.respuestasMap = {};
  }

  public guardarEvaluacion(): void {
    const doc = this.evaluandoDocente();
    const mat = this.evaluandoMateria();
    const inst = this.instrumentoVigente();
    if (!doc || !mat || !inst) return;

    const respuestas: EvaluacionDocenteRespuesta[] = Object.entries(this.respuestasMap).map(([critId, pts]) => ({
      criterioId: critId,
      puntuacion: pts
    }));

    const sede = this.sedes().find(s => s.code === this.filtroSedeCodigo);
    const carrera = this.carreras().find(c => c.careerCode === this.filtroCarreraCodigo);
    const user = this.auth.usuario();

    const payload: EvaluacionDocenteAplicarRequest = {
      instrumentoId: inst.id,
      gestion: this.storage.gestionActiva(),
      sedeId: sede?.branchOfficeId,
      sedeCodigo: this.filtroSedeCodigo,
      sedeNombre: sede?.name || this.filtroSedeCodigo,
      carreraId: carrera?.careerId,
      carreraCodigo: this.filtroCarreraCodigo,
      carreraNombre: carrera?.careerName || this.filtroCarreraCodigo,
      materiaCodigo: mat.materiaCodigo,
      materiaNombre: mat.materiaNombre,
      grupoCodigo: mat.grupoCodigo,
      docenteNombre: doc.docenteNombre,
      docenteIdentificacion: doc.docenteCi,
      evaluadorNombre: user?.nombreCompleto || 'Director de Carrera',
      evaluadorRol: user?.rolNombre || 'DIRECTOR_CARRERA',
      fechaEvaluacion: this.formFechaAplicacion,
      horaEvaluacion: this.formHoraAplicacion,
      observaciones: this.formObservaciones,
      respuestas: respuestas
    };

    this.guardandoEvaluacion.set(true);
    this.evaluacionService.aplicarEvaluacion(payload).subscribe({
      next: guardado => {
        this.guardandoEvaluacion.set(false);
        this.cerrarModalEvaluacion();
        this.mostrarToast(`Evaluación de '${doc.docenteNombre}' en '${mat.materiaNombre}' guardada con éxito (${guardado.puntajeTotal}/${guardado.puntajeMaximo} Pts).`);
        this.recargarPlan();
      },
      error: err => {
        this.guardandoEvaluacion.set(false);
        this.mostrarToast('Error al guardar la evaluación.');
        console.error(err);
      }
    });
  }

  public confirmarRestablecer(doc: DocenteEvaluacionRow, mat: MateriaDocenteItem): void {
    this.materiaParaRestablecer.set({ doc, mat });
  }

  public ejecutarRestablecer(): void {
    const item = this.materiaParaRestablecer();
    if (!item || !item.mat.registroEvaluacion) return;

    const regId = item.mat.registroEvaluacion.id;
    this.guardandoEvaluacion.set(true);
    this.evaluacionService.restablecerEvaluacion(regId).subscribe({
      next: () => {
        this.guardandoEvaluacion.set(false);
        this.materiaParaRestablecer.set(null);
        this.mostrarToast(`Evaluación de '${item.doc.docenteNombre}' en '${item.mat.materiaNombre}' restablecida correctamente.`);
        this.recargarPlan();
      },
      error: err => {
        this.guardandoEvaluacion.set(false);
        this.mostrarToast('Error al restablecer la evaluación.');
        console.error(err);
      }
    });
  }

  public verCriteriosInstrumento(inst: EvaluacionInstrumento): void {
    if (inst.secciones && inst.secciones.length > 0) {
      this.instrumentoParaVer.set(inst);
    } else {
      this.evaluacionService.obtenerInstrumentoPorId(inst.id).subscribe({
        next: full => this.instrumentoParaVer.set(full),
        error: () => this.mostrarToast('No fue posible cargar el detalle del instrumento.')
      });
    }
  }

  public descargarReporteCarreraPdf(): void {
    const docentes = this.docentesTotales();
    if (docentes.length === 0) {
      this.mostrarToast('No hay datos de docentes para generar el reporte.');
      return;
    }

    const carreraNombre = this.filtroCarreraNombre();
    const sedeNombre = this.sedes().find(s => s.code === this.filtroSedeCodigo)?.name || this.filtroSedeCodigo;
    const gestion = this.storage.gestionActiva();
    const instVigente = this.instrumentoVigente();
    const instNom = instVigente?.titulo || 'Evaluación de la Competencia Docente';

    // Agrupación y conteo de todos los instrumentos aplicados en la carrera
    const instUsoMap = new Map<string, number>();
    let totalEvaluacionesCarrera = 0;

    docentes.forEach(d => {
      d.materias.forEach(m => {
        if (m.registroEvaluacion) {
          totalEvaluacionesCarrera++;
          const nom = (m.registroEvaluacion.instrumentoTitulo || instNom).trim();
          instUsoMap.set(nom, (instUsoMap.get(nom) || 0) + 1);
        }
      });
    });

    const instEntries = Array.from(instUsoMap.entries()).map(([titulo, count]) => ({
      titulo,
      count
    }));

    // Formatear listado con [cantidad]
    // Ejemplo: "EVALUACIÓN DE LA COMPETENCIA DOCENTE [1]   ·   EVALUACIÓN DE LA COMPETENCIA DOCENTE (COPIA) [1]"
    const instrumentosTextoResumen = instEntries.length > 0
      ? instEntries.map(e => `${e.titulo} [${e.count}]`).join('   ·   ')
      : `${instNom} [0]`;

    // Cálculo del promedio general de la carrera
    const conPuntaje = docentes.filter(d => d.promedioPuntaje !== null);
    const promedioGeneral = conPuntaje.length > 0
      ? (conPuntaje.reduce((acc, d) => acc + (d.promedioPuntaje || 0), 0) / conPuntaje.length).toFixed(1)
      : '—';

    // Generador jsPDF tamaño Carta
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 215.9;
    const pageHeight = 279.4;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2; // 187.9 mm

    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 247, g: 249, b: 252 };
    const border = { r: 215, g: 222, b: 232 };
    const green = { r: 16, g: 130, b: 80 };
    const blue = { r: 25, g: 90, b: 180 };
    const amber = { r: 185, g: 100, b: 15 };

    const fechaStr = new Date().toLocaleDateString('es-ES', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const dibujarCabecera = (pagActual: number) => {
      // Logo institucional UNITEPC estratégico en esquina superior izquierda
      try {
        pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8.5, 36, 8.1);
      } catch (e) {
        console.warn('No se pudo incrustar el logo en el PDF', e);
      }

      const textStartX = margin + 40;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 11);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA)', textStartX, 14.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text('REPORTE OFICIAL DE EVALUACIÓN DOCENTE POR CARRERA', textStartX, 19);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      const labelInstHeader = instEntries.length > 1 ? 'INSTRUMENTOS APLICADOS:' : 'INSTRUMENTO APLICADO:';
      const titPrincipal = pdf.splitTextToSize(`${labelInstHeader} ${instrumentosTextoResumen.toUpperCase()}`, 115);
      pdf.text(titPrincipal[0], textStartX, 23);

      // Metadatos derecha
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`Emisión: ${fechaStr}`, pageWidth - margin, 11, { align: 'right' });
      pdf.text(`Gestión: ${gestion}`, pageWidth - margin, 15, { align: 'right' });
      pdf.text(`Página ${pagActual}`, pageWidth - margin, 19, { align: 'right' });

      pdf.setDrawColor(purple.r, purple.g, purple.b);
      pdf.setLineWidth(0.5);
      pdf.line(margin, 25.5, pageWidth - margin, 25.5);
    };

    const dibujarCabeceraTabla = (currY: number): number => {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.2);
      pdf.rect(margin, currY, contentWidth, 7, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);

      pdf.text('#', margin + 3, currY + 4.5);
      pdf.text('DOCENTE EVALUADO / C.I.', margin + 12, currY + 4.5);
      pdf.text('MATERIAS ASIGNADAS', margin + 84, currY + 4.5);
      pdf.text('% AVANCE', margin + 126, currY + 4.5, { align: 'center' });
      pdf.text('CALIFICACIÓN', margin + 152, currY + 4.5, { align: 'center' });
      pdf.text('ESTADO / CONCEPTO', margin + 174, currY + 4.5, { align: 'center' });

      return currY + 7;
    };

    let paginaActual = 1;
    dibujarCabecera(paginaActual);

    // Metadata Box (Página 1) - Con listado completo de instrumentos aplicados y [conteo]
    const instLines = pdf.splitTextToSize(instrumentosTextoResumen, contentWidth - 6);
    const extraLine = instLines.length > 1;
    const metaY = 30;
    const metaH = extraLine ? 22 : 18;
    pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.setLineWidth(0.2);
    pdf.roundedRect(margin, metaY, contentWidth, metaH, 1.5, 1.5, 'FD');

    const colW = contentWidth / 3;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('SEDE ACADÉMICA:', margin + 3, metaY + 4);
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text(sedeNombre, margin + 3, metaY + 8);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('CARRERA:', margin + colW + 3, metaY + 4);
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    const carreraTruncada = pdf.splitTextToSize(`${carreraNombre} (${this.filtroCarreraCodigo})`, colW - 6)[0];
    pdf.text(carreraTruncada, margin + colW + 3, metaY + 8);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('GESTIÓN ACADÉMICA:', margin + colW * 2 + 3, metaY + 4);
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text(`Gestión ${gestion}`, margin + colW * 2 + 3, metaY + 8);

    // Divisor horizontal interior
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.setLineWidth(0.15);
    pdf.line(margin + 2, metaY + 10.5, margin + contentWidth - 2, metaY + 10.5);

    // Fila 2: Listado de instrumentos usados con [cantidad]
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    const labelBox = instEntries.length > 1
      ? `INSTRUMENTOS UTILIZADOS EN LA CARRERA (${instEntries.length}):`
      : 'INSTRUMENTO OFICIAL APLICADO:';
    pdf.text(labelBox, margin + 3, metaY + 14);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text(instLines[0], margin + 3, metaY + 17.2);
    if (extraLine) {
      pdf.text(instLines[1], margin + 3, metaY + 20.4);
    }

    // KPI Summary Strip (Página 1)
    const kpiY = metaY + metaH + 3;
    const kpiH = 11;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(margin, kpiY, contentWidth, kpiH, 1.5, 1.5, 'FD');

    const kpiColW = contentWidth / 5;
    const kpis = [
      { label: 'TOTAL DOCENTES', val: `${docentes.length}`, color: dark },
      { label: 'COMPLETOS (100%)', val: `${this.totalCompletados()}`, color: green },
      { label: 'EN PROGRESO', val: `${this.totalEnProgreso()}`, color: blue },
      { label: 'PENDIENTES', val: `${this.totalSinEvaluar()}`, color: amber },
      { label: 'PROMEDIO CARRERA', val: `${promedioGeneral} Pts`, color: purple }
    ];

    kpis.forEach((kpi, idx) => {
      const x = margin + idx * kpiColW;
      if (idx > 0) {
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.line(x, kpiY + 1.5, x, kpiY + kpiH - 1.5);
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(kpi.label, x + kpiColW / 2, kpiY + 4, { align: 'center' });

      pdf.setFontSize(8.5);
      pdf.setTextColor(kpi.color.r, kpi.color.g, kpi.color.b);
      pdf.text(kpi.val, x + kpiColW / 2, kpiY + 8.5, { align: 'center' });
    });

    let currentY = kpiY + kpiH + 5;
    currentY = dibujarCabeceraTabla(currentY);

    // Filas de Docentes
    docentes.forEach((d, idx) => {
      const rowH = 8.5;
      if (currentY + rowH > pageHeight - 45) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        currentY = 30;
        currentY = dibujarCabeceraTabla(currentY);
      }

      if (idx % 2 === 1) {
        pdf.setFillColor(252, 253, 254);
        pdf.rect(margin, currentY, contentWidth, rowH, 'F');
      }

      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.15);
      pdf.line(margin, currentY + rowH, margin + contentWidth, currentY + rowH);

      // #
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`${idx + 1}`, margin + 3, currentY + 5);

      // Docente + CI
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      const nombreCorto = pdf.splitTextToSize(d.docenteNombre, 68)[0];
      pdf.text(nombreCorto, margin + 12, currentY + 4.2);
      if (d.docenteCi) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(5.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text(`C.I. ${d.docenteCi}`, margin + 12, currentY + 7.2);
      }

      // Materias
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(`${d.evaluadasCount} de ${d.totalMaterias} evaluadas`, margin + 84, currentY + 5);

      // % Avance
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      const colAvance = d.porcentajeEvaluacion === 100 ? green : d.porcentajeEvaluacion > 0 ? blue : amber;
      pdf.setTextColor(colAvance.r, colAvance.g, colAvance.b);
      pdf.text(`${d.porcentajeEvaluacion}%`, margin + 126, currentY + 5, { align: 'center' });

      // Calificación
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      if (d.promedioPuntaje !== null) {
        pdf.setTextColor(dark.r, dark.g, dark.b);
        pdf.text(`${d.promedioPuntaje} Pts`, margin + 152, currentY + 5, { align: 'center' });
      } else {
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text('—', margin + 152, currentY + 5, { align: 'center' });
      }

      // Estado / Concepto
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      let concepto = 'Pendiente';
      let colConc = amber;
      if (d.promedioPuntaje !== null) {
        if (d.promedioPuntaje >= 80) {
          concepto = 'Sobresaliente';
          colConc = green;
        } else if (d.promedioPuntaje >= 51) {
          concepto = 'Aprobado';
          colConc = blue;
        } else {
          concepto = 'Insuficiente';
          colConc = { r: 180, g: 30, b: 30 };
        }
      }
      pdf.setTextColor(colConc.r, colConc.g, colConc.b);
      pdf.text(concepto, margin + 174, currentY + 5, { align: 'center' });

      currentY += rowH;
    });

    // =========================================================================
    // BLOQUE DE FIRMA DEL DIRECTOR DE CARRERA AL FINAL DEL REPORTE
    // =========================================================================
    if (currentY + 45 > pageHeight - 16) {
      pdf.addPage();
      paginaActual++;
      dibujarCabecera(paginaActual);
      currentY = 40;
    } else {
      currentY += 15;
    }

    const sigW = 75;
    const sig1X = margin + 12;
    const sig2X = pageWidth - margin - sigW - 12;

    // Línea de firma 1: Director de Carrera
    pdf.setDrawColor(dark.r, dark.g, dark.b);
    pdf.setLineWidth(0.4);
    pdf.line(sig1X, currentY + 18, sig1X + sigW, currentY + 18);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    const usuarioActivo = this.auth.usuario();
    const esVicerrector = usuarioActivo?.rol === 'VICERRECTOR';
    const esDirector = usuarioActivo?.rol === 'DIRECTOR_CARRERA';
    const tituloFirma = esVicerrector ? 'FIRMA DEL VICERRECTOR ACADÉMICO' : 'FIRMA DEL DIRECTOR DE CARRERA';
    const cargoFirma = esVicerrector ? 'VICERRECTORADO ACADÉMICO NACIONAL' : `CARRERA: ${carreraNombre}`;
    const nombreFirmante = usuarioActivo?.nombreCompleto 
      ? usuarioActivo.nombreCompleto 
      : (esVicerrector ? 'VICERRECTORADO ACADÉMICO' : 'DIRECCIÓN DE CARRERA');

    pdf.text(tituloFirma, sig1X + sigW / 2, currentY + 22, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(nombreFirmante, sig1X + sigW / 2, currentY + 26, { align: 'center' });
    pdf.text(cargoFirma, sig1X + sigW / 2, currentY + 30, { align: 'center' });

    // Línea de firma 2: Sello Oficial Dirección / Vicerrectorado
    pdf.line(sig2X, currentY + 18, sig2X + sigW, currentY + 18);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('SELLO OFICIAL DE LA DIRECCIÓN', sig2X + sigW / 2, currentY + 22, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS', sig2X + sigW / 2, currentY + 26, { align: 'center' });
    pdf.text(`SEDE ACADÉMICA ${sedeNombre}`, sig2X + sigW / 2, currentY + 30, { align: 'center' });

    // Pie de página institucional
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(6);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(
      'Este documento constituye el reporte oficial consolidado de evaluación docente emitido por el Sistema de Evaluación Académica (SEA).',
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );

    const safeName = carreraNombre.replace(/\s+/g, '_').substring(0, 30);
    pdf.save(`Reporte_Evaluacion_Docente_${safeName}_${gestion}.pdf`);
    this.mostrarToast('Reporte oficial en PDF generado y descargado exitosamente.');
  }

  public descargarFichaPdf(reg: EvaluacionDocenteRegistro): void {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 215.9;
    const pageHeight = 279.4;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;

    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 247, g: 249, b: 252 };
    const border = { r: 215, g: 222, b: 232 };

    // Logo institucional UNITEPC estratégico en esquina superior izquierda
    try {
      pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8.5, 36, 8.1);
    } catch (e) {
      console.warn('No se pudo incrustar el logo en el PDF', e);
    }

    const textStartX = margin + 40;

    // Cabecera Oficial
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 11);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA)', textStartX, 14.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('FICHA OFICIAL DE EVALUACIÓN INDIVIDUAL', textStartX, 19);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    const instTxt = reg.instrumentoTitulo ? reg.instrumentoTitulo.toUpperCase() : 'EVALUACIÓN DE LA COMPETENCIA DOCENTE';
    const titFichaCorto = pdf.splitTextToSize(`INSTRUMENTO APLICADO: ${instTxt}`, 110)[0];
    pdf.text(titFichaCorto, textStartX, 23);

    pdf.setDrawColor(purple.r, purple.g, purple.b);
    pdf.setLineWidth(0.5);
    pdf.line(margin, 25.5, pageWidth - margin, 25.5);

    // Cuadro de Datos Generales
    const metaY = 30;
    const metaH = 34;
    pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.setLineWidth(0.2);
    pdf.roundedRect(margin, metaY, contentWidth, metaH, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text('DATOS GENERALES DE LA EVALUACIÓN', margin + 3, metaY + 5);

    pdf.setFontSize(7);
    pdf.setTextColor(dark.r, dark.g, dark.b);

    const col1X = margin + 3;
    const col2X = margin + contentWidth / 2 + 3;

    pdf.text(`DOCENTE EVALUADO: ${reg.docenteNombre}`, col1X, metaY + 11);
    pdf.text(`C.I.: ${reg.docenteIdentificacion || '—'}`, col2X, metaY + 11);

    pdf.text(`ASIGNATURA: ${reg.materiaNombre} (${reg.materiaCodigo})`, col1X, metaY + 16);
    pdf.text(`GRUPO / GESTIÓN: ${reg.grupoCodigo} · ${reg.gestion}`, col2X, metaY + 16);

    pdf.text(`CARRERA: ${reg.carreraNombre}`, col1X, metaY + 21);
    pdf.text(`SEDE ACADÉMICA: ${reg.sedeNombre}`, col2X, metaY + 21);

    pdf.text(`EVALUADOR / DIRECTOR: ${reg.evaluadorNombre} (${reg.evaluadorRol})`, col1X, metaY + 26);
    pdf.text(`FECHA / HORA: ${reg.fechaEvaluacion} ${reg.horaEvaluacion || ''}`, col2X, metaY + 26);

    pdf.text(`INSTRUMENTO OFICIAL: ${reg.instrumentoTitulo}`, col1X, metaY + 31);

    // Resumen de Puntajes por Dimensión
    const scoreY = metaY + metaH + 4;
    const scoreH = 14;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(margin, scoreY, contentWidth, scoreH, 1.5, 1.5, 'FD');

    const scoreColW = contentWidth / 4;
    const scores = [
      { label: 'COMPETENCIA ACTITUDINAL', val: `${reg.puntajeActitudinal} Pts` },
      { label: 'COMPETENCIA PROCEDIMENTAL', val: `${reg.puntajeProcedimental} Pts` },
      { label: 'COMPETENCIA COGNITIVA', val: `${reg.puntajeCognitivo} Pts` },
      { label: 'PUNTAJE FINAL CONSOLIDADO', val: `${reg.puntajeTotal} / ${reg.puntajeMaximo} Pts (${reg.porcentaje}%)` }
    ];

    scores.forEach((sc, idx) => {
      const x = margin + idx * scoreColW;
      if (idx > 0) {
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.line(x, scoreY + 2, x, scoreY + scoreH - 2);
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(sc.label, x + scoreColW / 2, scoreY + 4.5, { align: 'center' });

      pdf.setFontSize(8.5);
      pdf.setTextColor(idx === 3 ? purple.r : dark.r, idx === 3 ? purple.g : dark.g, idx === 3 ? purple.b : dark.b);
      pdf.text(sc.val, x + scoreColW / 2, scoreY + 10, { align: 'center' });
    });

    let currY = scoreY + scoreH + 5;

    // Tabla de Respuestas por Criterio
    if (reg.respuestas && reg.respuestas.length > 0) {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.rect(margin, currY, contentWidth, 6, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('#', margin + 3, currY + 4);
      pdf.text('CRITERIO / INDICADOR DE DESEMPEÑO DOCENTE', margin + 12, currY + 4);
      pdf.text('DIMENSIÓN', margin + 140, currY + 4);
      pdf.text('CALIFICACIÓN (1-5)', margin + 172, currY + 4, { align: 'center' });

      currY += 6;

      reg.respuestas.forEach((r, idx) => {
        const rowH = 6.5;
        if (currY + rowH > pageHeight - 55) {
          pdf.addPage();
          currY = 20;
        }

        if (idx % 2 === 1) {
          pdf.setFillColor(252, 253, 254);
          pdf.rect(margin, currY, contentWidth, rowH, 'F');
        }

        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.line(margin, currY + rowH, margin + contentWidth, currY + rowH);

        // Buscar enunciado oficial en el instrumento vigente
        let critEnunciado = `Indicador #${r.numero || idx + 1}`;
        let secNombre = r.seccionCodigo || 'General';
        if (this.instrumentoVigente()?.secciones) {
          for (const s of this.instrumentoVigente()!.secciones!) {
            const foundCrit = s.criterios?.find(cr => cr.id === r.criterioId);
            if (foundCrit) {
              critEnunciado = foundCrit.enunciado;
              secNombre = s.nombre;
              break;
            }
          }
        }

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(6.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text(r.numero || `${idx + 1}`, margin + 3, currY + 4.2);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        const enun = pdf.splitTextToSize(critEnunciado, 124)[0];
        pdf.text(enun, margin + 12, currY + 4.2);

        pdf.setFontSize(5.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text(pdf.splitTextToSize(secNombre, 28)[0], margin + 140, currY + 4.2);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7);
        pdf.setTextColor(purple.r, purple.g, purple.b);
        pdf.text(`${r.puntuacion} / 5`, margin + 172, currY + 4.2, { align: 'center' });

        currY += rowH;
      });
    }

    // Observaciones si existen
    if (reg.observaciones) {
      currY += 3;
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.roundedRect(margin, currY, contentWidth, 12, 1, 1, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text('OBSERVACIONES / RECOMENDACIONES:', margin + 3, currY + 4);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(pdf.splitTextToSize(reg.observaciones, contentWidth - 6)[0], margin + 3, currY + 8.5);

      currY += 14;
    } else {
      currY += 4;
    }

    // Firmas al pie de la Ficha
    if (currY + 35 > pageHeight - 12) {
      pdf.addPage();
      currY = 30;
    } else {
      currY += 10;
    }

    const sigW = 75;
    const sig1X = margin + 12;
    const sig2X = pageWidth - margin - sigW - 12;

    // Firma Docente
    pdf.setDrawColor(dark.r, dark.g, dark.b);
    pdf.setLineWidth(0.4);
    pdf.line(sig1X, currY + 16, sig1X + sigW, currY + 16);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('FIRMA DEL DOCENTE EVALUADO', sig1X + sigW / 2, currY + 20, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(reg.docenteNombre, sig1X + sigW / 2, currY + 24, { align: 'center' });

    // Firma Director de Carrera / Evaluador
    pdf.line(sig2X, currY + 16, sig2X + sigW, currY + 16);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('DIRECTOR DE CARRERA / RESPONSABLE', sig2X + sigW / 2, currY + 20, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(reg.evaluadorNombre, sig2X + sigW / 2, currY + 24, { align: 'center' });
    pdf.text(`CARRERA: ${reg.carreraNombre}`, sig2X + sigW / 2, currY + 28, { align: 'center' });

    pdf.save(`Ficha_Evaluacion_${reg.docenteNombre.replace(/\s+/g, '_')}_${reg.materiaCodigo}.pdf`);
    this.mostrarToast(`Ficha de evaluación de ${reg.docenteNombre} descargada en PDF.`);
  }


  public descargarReporteDocentePdf(doc: DocenteEvaluacionRow): void {
    if (doc.evaluadasCount === 0) {
      this.mostrarToast(`El docente ${doc.docenteNombre} aún no tiene materias evaluadas.`);
      return;
    }

    const carreraNombre = this.filtroCarreraNombre();
    const sedeNombre = this.sedes().find(s => s.code === this.filtroSedeCodigo)?.name || this.filtroSedeCodigo;
    const gestion = this.storage.gestionActiva();
    const instVigente = this.instrumentoVigente();
    const instNom = instVigente?.titulo || 'Evaluación de la Competencia Docente';

    // Agrupación de instrumentos aplicados a este docente
    const teacherInstMap = new Map<string, number>();
    doc.materias.forEach(m => {
      if (m.registroEvaluacion) {
        const nom = (m.registroEvaluacion.instrumentoTitulo || instNom).trim();
        teacherInstMap.set(nom, (teacherInstMap.get(nom) || 0) + 1);
      }
    });
    const teacherInstEntries = Array.from(teacherInstMap.entries()).map(([titulo, count]) => ({ titulo, count }));
    const teacherInstResumen = teacherInstEntries.length > 0
      ? teacherInstEntries.map(e => `${e.titulo} [${e.count}]`).join('   ·   ')
      : `${instNom} [0]`;

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 215.9;
    const pageHeight = 279.4;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;

    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 247, g: 249, b: 252 };
    const border = { r: 215, g: 222, b: 232 };
    const green = { r: 16, g: 130, b: 80 };
    const blue = { r: 25, g: 90, b: 180 };
    const amber = { r: 185, g: 100, b: 15 };

    const fechaStr = new Date().toLocaleDateString('es-ES', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    let concepto = '—';
    let colConc = muted;
    if (doc.promedioPuntaje !== null) {
      if (doc.promedioPuntaje >= 85) {
        concepto = 'Sobresaliente';
        colConc = green;
      } else if (doc.promedioPuntaje >= 70) {
        concepto = 'Bueno';
        colConc = green;
      } else if (doc.promedioPuntaje >= 51) {
        concepto = 'Aprobado';
        colConc = blue;
      } else {
        concepto = 'Insuficiente';
        colConc = { r: 180, g: 30, b: 30 };
      }
    }

    const dibujarCabecera = (pagActual: number) => {
      // Logo institucional UNITEPC estratégico en esquina superior izquierda
      try {
        pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8.5, 36, 8.1);
      } catch (e) {
        console.warn('No se pudo incrustar el logo en el PDF', e);
      }

      const textStartX = margin + 40;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 11);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA)', textStartX, 14.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text('INFORME DETALLADO DE DESEMPEÑO DOCENTE', textStartX, 19);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      const labelInstHeader = teacherInstEntries.length > 1 ? 'INSTRUMENTOS APLICADOS:' : 'INSTRUMENTO APLICADO:';
      const tituloInstCorto = pdf.splitTextToSize(`${labelInstHeader} ${teacherInstResumen.toUpperCase()}`, 115)[0];
      pdf.text(tituloInstCorto, textStartX, 23);

      // Metadatos derecha
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`Emisión: ${fechaStr}`, pageWidth - margin, 11, { align: 'right' });
      pdf.text(`Gestión: ${gestion}`, pageWidth - margin, 15, { align: 'right' });
      pdf.text(`Página ${pagActual}`, pageWidth - margin, 19, { align: 'right' });

      pdf.setDrawColor(purple.r, purple.g, purple.b);
      pdf.setLineWidth(0.5);
      pdf.line(margin, 25.5, pageWidth - margin, 25.5);
    };

    let paginaActual = 1;
    dibujarCabecera(paginaActual);

    // Cuadro de Datos Generales del Docente (Página 1)
    const metaY = 30;
    const metaH = 22;
    pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.setLineWidth(0.2);
    pdf.roundedRect(margin, metaY, contentWidth, metaH, 1.5, 1.5, 'FD');

    const col1X = margin + 3;
    const col2X = margin + contentWidth / 2 + 3;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('DOCENTE EVALUADO:', col1X, metaY + 4.5);
    pdf.setFontSize(8.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text(doc.docenteNombre, col1X, metaY + 9);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('CÉDULA DE IDENTIDAD:', col2X, metaY + 4.5);
    pdf.setFontSize(8);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text(doc.docenteCi || 'No registrada', col2X, metaY + 9);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('CARRERA:', col1X, metaY + 14);
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text(`${carreraNombre} (${this.filtroCarreraCodigo})`, col1X, metaY + 18.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('SEDE / GESTIÓN:', col2X, metaY + 14);
    pdf.setFontSize(7.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text(`${sedeNombre} · Gestión ${gestion}`, col2X, metaY + 18.5);

    // KPI Strip de Desempeño
    const kpiY = metaY + metaH + 3;
    const kpiH = 12;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(margin, kpiY, contentWidth, kpiH, 1.5, 1.5, 'FD');

    const kpiColW = contentWidth / 4;
    const kpis = [
      { label: 'MATERIAS ASIGNADAS', val: `${doc.totalMaterias}`, color: dark },
      { label: 'MATERIAS EVALUADAS', val: `${doc.evaluadasCount} (${doc.porcentajeEvaluacion}%)`, color: doc.porcentajeEvaluacion === 100 ? green : blue },
      { label: 'PROMEDIO FINAL', val: `${doc.promedioPuntaje ?? '—'} / 100 Pts`, color: purple },
      { label: 'CONCEPTO CUALITATIVO', val: concepto, color: colConc }
    ];

    kpis.forEach((kpi, idx) => {
      const x = margin + idx * kpiColW;
      if (idx > 0) {
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.line(x, kpiY + 1.5, x, kpiY + kpiH - 1.5);
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(kpi.label, x + kpiColW / 2, kpiY + 4, { align: 'center' });

      pdf.setFontSize(8.5);
      pdf.setTextColor(kpi.color.r, kpi.color.g, kpi.color.b);
      pdf.text(kpi.val, x + kpiColW / 2, kpiY + 9, { align: 'center' });
    });

    // Tabla Detallada de Asignaturas
    let currY = kpiY + kpiH + 5;

    const dibujarCabeceraTablaMaterias = (y: number): number => {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.2);
      pdf.rect(margin, y, contentWidth, 7, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);

      pdf.text('#', margin + 3, y + 4.5);
      pdf.text('CÓDIGO / ASIGNATURA', margin + 10, y + 4.5);
      pdf.text('GRUPO', margin + 78, y + 4.5);
      pdf.text('FECHA EVAL.', margin + 98, y + 4.5);
      pdf.text('COMP. ACT / PROC / COG', margin + 122, y + 4.5);
      pdf.text('PUNTAJE TOTAL', margin + 162, y + 4.5, { align: 'center' });
      pdf.text('ESTADO', margin + 180, y + 4.5, { align: 'center' });

      return y + 7;
    };

    currY = dibujarCabeceraTablaMaterias(currY);

    doc.materias.forEach((mat, idx) => {
      const rowH = 9.5;
      if (currY + rowH > pageHeight - 50) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        currY = 32;
        currY = dibujarCabeceraTablaMaterias(currY);
      }

      if (idx % 2 === 1) {
        pdf.setFillColor(252, 253, 254);
        pdf.rect(margin, currY, contentWidth, rowH, 'F');
      }

      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.setLineWidth(0.15);
      pdf.line(margin, currY + rowH, margin + contentWidth, currY + rowH);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(String(idx + 1).padStart(2, '0'), margin + 3, currY + 4.5);

      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.setFontSize(7);
      const matNom = pdf.splitTextToSize(`${mat.materiaCodigo} - ${mat.materiaNombre}`, 66)[0];
      pdf.text(matNom, margin + 10, currY + 4.5);

      const reg = mat.registroEvaluacion;
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      const txtInstMat = reg ? `Test: ${reg.instrumentoTitulo || 'Oficial UNITEPC'}` : `Test: ${instNom} (Pendiente)`;
      pdf.text(pdf.splitTextToSize(txtInstMat, 66)[0], margin + 10, currY + 8);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.text(mat.grupoCodigo, margin + 78, currY + 5.5);

      if (reg) {
        pdf.text(reg.fechaEvaluacion, margin + 98, currY + 5.5);
        pdf.text(`${reg.puntajeActitudinal} / ${reg.puntajeProcedimental} / ${reg.puntajeCognitivo}`, margin + 122, currY + 5.5);

        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(purple.r, purple.g, purple.b);
        pdf.text(`${reg.puntajeTotal} / ${reg.puntajeMaximo} (${reg.porcentaje}%)`, margin + 162, currY + 5.5, { align: 'center' });

        pdf.setTextColor(green.r, green.g, green.b);
        pdf.text('EVALUADO', margin + 180, currY + 5.5, { align: 'center' });
      } else {
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text('—', margin + 98, currY + 5.5);
        pdf.text('—', margin + 122, currY + 5.5);
        pdf.text('—', margin + 162, currY + 5.5, { align: 'center' });

        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(amber.r, amber.g, amber.b);
        pdf.text('PENDIENTE', margin + 180, currY + 5.5, { align: 'center' });
      }

      currY += rowH;
    });

    // Sección: Patrón de Respuestas / Matriz Horizontal del Director por Asignatura
    const matsEvaluadas = doc.materias.filter(m => !!m.registroEvaluacion);
    if (matsEvaluadas.length > 0) {
      currY += 5;
      if (currY + 28 > pageHeight - 45) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        currY = 32;
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('PATRÓN DE RESPUESTAS REGISTRADAS POR LA DIRECCIÓN (MATRIZ DE CALIFICACIÓN 1 A 5)', margin, currY);
      currY += 3.5;

      matsEvaluadas.forEach(m => {
        const reg = m.registroEvaluacion!;
        const rawRespuestas = reg.respuestas || [];
        const respuestasOrdenadas = [...rawRespuestas].sort((a, b) => {
          const numA = parseFloat((a.numero || '').replace(/[^0-9.]/g, '')) || 0;
          const numB = parseFloat((b.numero || '').replace(/[^0-9.]/g, '')) || 0;
          if (numA && numB) return numA - numB;
          return (a.numero || '').localeCompare(b.numero || '');
        });

        const matrixH = 22;
        if (currY + matrixH > pageHeight - 45) {
          pdf.addPage();
          paginaActual++;
          dibujarCabecera(paginaActual);
          currY = 32;
        }

        // Subcabecera de la Materia
        const subHeadH = 7.5;
        pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.setLineWidth(0.2);
        pdf.rect(margin, currY, contentWidth, subHeadH, 'FD');

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(6.5);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        const matTit = pdf.splitTextToSize(`ASIGNATURA: ${m.materiaCodigo} - ${m.materiaNombre} (Grupo ${m.grupoCodigo})`, 110)[0];
        pdf.text(matTit, margin + 3, currY + 3.2);

        pdf.setTextColor(purple.r, purple.g, purple.b);
        pdf.text(`PUNTAJE: ${reg.puntajeTotal} / ${reg.puntajeMaximo} Pts (${reg.porcentaje}%)`, margin + 115, currY + 3.2);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5.5);
        pdf.setTextColor(purple.r, purple.g, purple.b);
        const txtInstSub = pdf.splitTextToSize(`INSTRUMENTO EVALUADO: ${reg.instrumentoTitulo || instNom}`, 130)[0];
        pdf.text(txtInstSub, margin + 3, currY + 6.3);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(5.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text(`Fecha de Aplicación: ${reg.fechaEvaluacion}`, pageWidth - margin - 3, currY + 6.3, { align: 'right' });

        currY += subHeadH;

        // Construcción de la matriz horizontal
        const totalCols = Math.max(respuestasOrdenadas.length, 20);
        const colLabelW = 27.9;
        const cellW = (contentWidth - colLabelW) / totalCols;

        // Fila 1: Encabezados de Dimensión / Competencia
        const row1H = 4.2;
        pdf.setFillColor(243, 245, 249);
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.rect(margin, currY, colLabelW, row1H, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text('DIMENSIÓN', margin + 2, currY + 2.9);

        if (totalCols === 20) {
          const actW = cellW * 7;
          const procW = cellW * 7;
          const cogW = cellW * 6;

          pdf.setFillColor(238, 242, 250);
          pdf.rect(margin + colLabelW, currY, actW, row1H, 'FD');
          pdf.setTextColor(purple.r, purple.g, purple.b);
          pdf.text('ACTITUDINAL (1.1 - 1.7)', margin + colLabelW + actW / 2, currY + 2.9, { align: 'center' });

          pdf.setFillColor(243, 247, 243);
          pdf.rect(margin + colLabelW + actW, currY, procW, row1H, 'FD');
          pdf.setTextColor(16, 120, 70);
          pdf.text('PROCEDIMENTAL (2.1 - 2.7)', margin + colLabelW + actW + procW / 2, currY + 2.9, { align: 'center' });

          pdf.setFillColor(253, 247, 240);
          pdf.rect(margin + colLabelW + actW + procW, currY, cogW, row1H, 'FD');
          pdf.setTextColor(170, 90, 15);
          pdf.text('COGNITIVA (3.1 - 3.6)', margin + colLabelW + actW + procW + cogW / 2, currY + 2.9, { align: 'center' });
        } else {
          pdf.setFillColor(238, 242, 250);
          pdf.rect(margin + colLabelW, currY, contentWidth - colLabelW, row1H, 'FD');
          pdf.setTextColor(purple.r, purple.g, purple.b);
          pdf.text('ITEMS EVALUADOS DEL INSTRUMENTO', margin + colLabelW + (contentWidth - colLabelW) / 2, currY + 2.9, { align: 'center' });
        }

        currY += row1H;

        // Fila 2: Número de Ítem / Pregunta
        const row2H = 4.2;
        pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
        pdf.rect(margin, currY, colLabelW, row2H, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        pdf.text('ÍTEM / PREGUNTA', margin + 2, currY + 2.9);

        for (let i = 0; i < totalCols; i++) {
          const x = margin + colLabelW + i * cellW;
          pdf.setFillColor(255, 255, 255);
          pdf.rect(x, currY, cellW, row2H, 'FD');

          const r = respuestasOrdenadas[i];
          const numTxt = r ? (r.numero || `${i + 1}`) : `${i + 1}`;
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(5);
          pdf.setTextColor(dark.r, dark.g, dark.b);
          pdf.text(numTxt, x + cellW / 2, currY + 2.9, { align: 'center' });
        }

        currY += row2H;

        // Fila 3: Valor Marcado (Puntaje 1 a 5)
        const row3H = 5.2;
        pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
        pdf.rect(margin, currY, colLabelW, row3H, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5);
        pdf.setTextColor(purple.r, purple.g, purple.b);
        pdf.text('VALOR ASIGNADO (1-5)', margin + 2, currY + 3.6);

        for (let i = 0; i < totalCols; i++) {
          const x = margin + colLabelW + i * cellW;
          const r = respuestasOrdenadas[i];
          const score = r ? r.puntuacion : null;

          if (score === 5) {
            pdf.setFillColor(220, 252, 231);
            pdf.setTextColor(16, 130, 80);
          } else if (score === 4) {
            pdf.setFillColor(209, 250, 229);
            pdf.setTextColor(5, 120, 80);
          } else if (score === 3) {
            pdf.setFillColor(239, 246, 255);
            pdf.setTextColor(25, 90, 180);
          } else if (score !== null && score > 0) {
            pdf.setFillColor(254, 226, 226);
            pdf.setTextColor(180, 30, 30);
          } else {
            pdf.setFillColor(250, 250, 250);
            pdf.setTextColor(muted.r, muted.g, muted.b);
          }

          pdf.rect(x, currY, cellW, row3H, 'FD');
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(7.5);
          pdf.text(score !== null ? `${score}` : '—', x + cellW / 2, currY + 3.8, { align: 'center' });
        }

        currY += row3H + 3.5;
      });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('Escala de Calificación del Director: 1 = Muy Deficiente  |  2 = Regular  |  3 = Aceptable  |  4 = Bueno  |  5 = Excelente', margin, currY);
      currY += 2;
    }

    // Sección de Observaciones y Retroalimentaciones por Asignatura (si existen)
    const materiasConObs = doc.materias.filter(m => m.registroEvaluacion?.observaciones?.trim());
    if (materiasConObs.length > 0) {
      currY += 4;
      if (currY + 25 > pageHeight - 45) {
        pdf.addPage();
        paginaActual++;
        dibujarCabecera(paginaActual);
        currY = 32;
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('OBSERVACIONES Y RETROALIMENTACIÓN DE LA DIRECCIÓN DE CARRERA', margin, currY);
      currY += 3;

      materiasConObs.forEach(m => {
        const obs = m.registroEvaluacion!.observaciones!.trim();
        const obsLines = pdf.splitTextToSize(`• [${m.materiaCodigo} - ${m.materiaNombre} · Gr. ${m.grupoCodigo}]: ${obs}`, contentWidth - 4);
        const boxH = Math.max(7, obsLines.length * 3.5 + 4);

        if (currY + boxH > pageHeight - 45) {
          pdf.addPage();
          paginaActual++;
          dibujarCabecera(paginaActual);
          currY = 32;
        }

        pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.rect(margin, currY, contentWidth, boxH, 'FD');

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6.5);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        pdf.text(obsLines, margin + 2, currY + 4);

        currY += boxH + 2;
      });
    }

    // Firmas Oficiales al pie del documento
    if (currY + 40 > pageHeight - 16) {
      pdf.addPage();
      paginaActual++;
      dibujarCabecera(paginaActual);
      currY = 38;
    } else {
      currY += 12;
    }

    const sigW = 75;
    const sig1X = margin + 12;
    const sig2X = pageWidth - margin - sigW - 12;

    // Firma 1: Director(a) de Carrera / Evaluador
    pdf.setDrawColor(dark.r, dark.g, dark.b);
    pdf.setLineWidth(0.4);
    pdf.line(sig1X, currY + 18, sig1X + sigW, currY + 18);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    const usuarioActivo = this.auth.usuario();
    const esVicerrector = usuarioActivo?.rol === 'VICERRECTOR';
    const esDirector = usuarioActivo?.rol === 'DIRECTOR_CARRERA';
    const tituloFirmaDoc = esVicerrector ? 'VICERRECTORADO ACADÉMICO' : 'DIRECCIÓN DE CARRERA / EVALUADOR';
    const cargoFirmaDoc = esVicerrector ? 'Vicerrectorado Académico Nacional' : `Carrera: ${carreraNombre}`;
    const nombreDirector = usuarioActivo?.nombreCompleto 
      ? usuarioActivo.nombreCompleto 
      : (esVicerrector ? 'VICERRECTORADO ACADÉMICO' : 'DIRECCIÓN ACADÉMICA');

    pdf.text(tituloFirmaDoc, sig1X + sigW / 2, currY + 22, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(nombreDirector, sig1X + sigW / 2, currY + 26, { align: 'center' });
    pdf.text(cargoFirmaDoc, sig1X + sigW / 2, currY + 30, { align: 'center' });

    // Firma 2: Docente Evaluado
    pdf.line(sig2X, currY + 18, sig2X + sigW, currY + 18);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('DOCENTE EVALUADO', sig2X + sigW / 2, currY + 22, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(doc.docenteNombre, sig2X + sigW / 2, currY + 26, { align: 'center' });
    pdf.text(`C.I.: ${doc.docenteCi || '—'} (Firma y Conformidad)`, sig2X + sigW / 2, currY + 30, { align: 'center' });

    // Pie de página
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(6);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text(
      'Este documento constituye el informe individual de evaluación de la competencia docente emitido por el Sistema de Evaluación Académica (SEA) de UNITEPC.',
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );

    const safeDoc = doc.docenteNombre.replace(/\s+/g, '_').substring(0, 30);
    pdf.save(`Reporte_Docente_${safeDoc}_${gestion}.pdf`);
    this.mostrarToast(`Reporte detallado en PDF del docente ${doc.docenteNombre} generado y descargado.`);
  }

  public abrirFichaEvaluacion(reg: EvaluacionDocenteRegistro): void {
    this.fichaVisualizada.set(reg);
  }

  public puedeEditarObservacionesDirector(): boolean {
    return this.puedeOperar();
  }

  public puedeDejarObservacionTercero(): boolean {
    const usr = this.auth.usuario();
    if (!usr) return false;
    return usr.rol === 'ADMINISTRADOR_SISTEMA' || 
           usr.rol === 'RESPONSABLE_EVALUACIONES' || 
           usr.rol === 'VICERRECTOR' || 
           Boolean(usr.puedeObservarEvaluacionDocente);
  }

  public abrirFichaOficial(doc: DocenteEvaluacionRow, mat: MateriaDocenteItem): void {
    this.cargarFichaOficial(
      this.storage.gestionActiva() || '2026-1',
      this.filtroSedeCodigo,
      this.filtroCarreraCodigo,
      mat.materiaCodigo,
      doc.docenteCi || '',
      doc.docenteNombre
    );
  }

  public abrirFichaOficialDesdeRatificacion(r: DocenteRatificacionMateria): void {
    this.cargarFichaOficial(
      r.gestion || this.storage.gestionActiva() || '2026-1',
      r.sedeCodigo,
      r.carreraCodigo,
      r.materiaCodigo,
      r.docenteCi || '',
      r.docenteNombre
    );
  }

  private cargarFichaOficial(
    gestion: string,
    sedeCodigo: string,
    carreraCodigo: string,
    materiaCodigo: string,
    docenteCi: string,
    docenteNombre: string
  ): void {
    this.cargandoFichaOficial.set(true);
    this.evaluacionService.obtenerFichaOficial(gestion, sedeCodigo, carreraCodigo, materiaCodigo, docenteCi, docenteNombre).subscribe({
      next: ficha => {
        this.fichaOficial.set(ficha);
        this.textoObsDirector.set(ficha.directorObservaciones || '');
        this.textoRetroalimentacionDirector.set(ficha.directorRetroalimentacion || '');
        const miUsuarioId = this.auth.usuario()?.id;
        const miNombre = this.auth.usuario()?.nombreCompleto;
        const miObs = ficha.observacionesTerceros?.find(o => (miUsuarioId && o.usuarioId === miUsuarioId) || (miNombre && o.usuarioNombre === miNombre));
        this.textoNuevaObsTercero.set(miObs?.observacion || '');
        this.cargandoFichaOficial.set(false);
      },
      error: () => {
        this.cargandoFichaOficial.set(false);
        this.mostrarToast('No se pudo obtener la Ficha Oficial de Evaluación de la Asignatura.');
      }
    });
  }

  public guardarObservacionesDirector(): void {
    const ficha = this.fichaOficial();
    if (!ficha) return;
    if (!ficha.directorRegistroId) {
      this.mostrarToast('Se requiere que el Director haya completado la evaluación para guardar observaciones.');
      return;
    }
    this.guardandoObsDirector.set(true);
    this.evaluacionService.guardarObservacionesDirector({
      registroId: ficha.directorRegistroId,
      observaciones: this.textoObsDirector(),
      retroalimentacion: this.textoRetroalimentacionDirector()
    }).subscribe({
      next: () => {
        this.guardandoObsDirector.set(false);
        this.fichaOficial.update(f => f ? {
          ...f,
          directorObservaciones: this.textoObsDirector(),
          directorRetroalimentacion: this.textoRetroalimentacionDirector()
        } : null);
        this.mostrarToast('Observaciones y retroalimentación pedagógica del Director guardadas.');
      },
      error: () => {
        this.guardandoObsDirector.set(false);
        this.mostrarToast('Error al guardar observaciones del Director.');
      }
    });
  }

  public guardarObservacionTercero(): void {
    const ficha = this.fichaOficial();
    if (!ficha) return;
    const obs = this.textoNuevaObsTercero().trim();
    if (!obs) {
      this.mostrarToast('Ingrese el texto de la observación.');
      return;
    }
    this.guardandoObsTercero.set(true);
    this.evaluacionService.guardarObservacionTercero({
      gestion: ficha.gestion,
      sedeCodigo: ficha.sedeCodigo,
      carreraCodigo: ficha.carreraCodigo,
      materiaCodigo: ficha.materiaCodigo,
      materiaNombre: ficha.materiaNombre,
      grupoCodigo: ficha.grupoCodigo,
      docenteCi: ficha.docenteCi,
      docenteNombre: ficha.docenteNombre,
      observacion: obs
    }).subscribe({
      next: observacionGuardada => {
        this.guardandoObsTercero.set(false);
        this.fichaOficial.update(f => {
          if (!f) return null;
          const index = f.observacionesTerceros.findIndex(o => o.usuarioId === observacionGuardada.usuarioId);
          const nuevas = [...(f.observacionesTerceros || [])];
          if (index >= 0) {
            nuevas[index] = observacionGuardada;
          } else {
            nuevas.push(observacionGuardada);
          }
          return { ...f, observacionesTerceros: nuevas };
        });
        this.mostrarToast('Observación de autoridad registrada exitosamente.');
      },
      error: () => {
        this.guardandoObsTercero.set(false);
        this.mostrarToast('Error al guardar la observación de autoridad.');
      }
    });
  }

  public descargarFichaOficialPdf(ficha: FichaOficialMateriaDocente): void {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
    const pageWidth = 215.9;
    const pageHeight = 279.4;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;

    const purple = { r: 49, g: 39, b: 130 };
    const dark = { r: 24, g: 30, b: 42 };
    const muted = { r: 100, g: 110, b: 125 };
    const lightBg = { r: 247, g: 249, b: 252 };
    const border = { r: 215, g: 222, b: 232 };
    const green = { r: 16, g: 138, b: 84 };
    const red = { r: 190, g: 24, b: 40 };

    // Logo institucional UNITEPC
    try {
      pdf.addImage(UNITEPC_LOGO_PNG, 'PNG', margin, 8.5, 36, 8.1);
    } catch (e) {
      console.warn('No se pudo incrustar el logo en el PDF', e);
    }

    const textStartX = margin + 40;

    // Cabecera Oficial
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', textStartX, 11);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('SISTEMA DE EVALUACIÓN ACADÉMICA (SEA)', textStartX, 14.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('FICHA OFICIAL DE EVALUACIÓN DOCENTE POR ASIGNATURA', textStartX, 19);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text(`GESTIÓN ACADÉMICA: ${ficha.gestion || 'VIGENTE'} · FICHA CONSOLIDADA INSTITUCIONAL`, textStartX, 23);

    pdf.setDrawColor(purple.r, purple.g, purple.b);
    pdf.setLineWidth(0.5);
    pdf.line(margin, 25.5, pageWidth - margin, 25.5);

    // Cuadro de Datos Generales
    const metaY = 28;
    const metaH = 28;
    pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.setLineWidth(0.2);
    pdf.roundedRect(margin, metaY, contentWidth, metaH, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text('DATOS GENERALES DE LA ASIGNATURA Y DEL DOCENTE', margin + 3, metaY + 4.5);

    pdf.setFontSize(6.5);
    pdf.setTextColor(dark.r, dark.g, dark.b);

    const col1X = margin + 3;
    const col2X = margin + contentWidth / 2 + 3;

    pdf.text(`DOCENTE: ${ficha.docenteNombre}`, col1X, metaY + 10);
    pdf.text(`C.I.: ${ficha.docenteCi || '—'}`, col2X, metaY + 10);

    pdf.text(`ASIGNATURA: ${ficha.materiaNombre} (${ficha.materiaCodigo})`, col1X, metaY + 15);
    pdf.text(`GRUPO / GESTIÓN: ${ficha.grupoCodigo} · ${ficha.gestion}`, col2X, metaY + 15);

    pdf.text(`CARRERA: ${ficha.carreraNombre}`, col1X, metaY + 20);
    pdf.text(`SEDE ACADÉMICA: ${ficha.sedeNombre}`, col2X, metaY + 20);

    pdf.text(`DIRECTOR DE CARRERA: ${ficha.directorCarreraNombre || ficha.directorEvaluadorNombre || 'Director de Carrera'}`, col1X, metaY + 25);
    pdf.text(`FECHA / HORA: ${ficha.directorFechaEvaluacion || '—'} ${ficha.directorHoraEvaluacion || ''}`, col2X, metaY + 25);

    // Resumen Consolidado (100 Pts)
    const scoreY = metaY + metaH + 3.5;
    const scoreH = 14;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(margin, scoreY, contentWidth, scoreH, 1.5, 1.5, 'FD');

    const scoreColW = contentWidth / 4;
    const consolidadoItems = [
      { label: 'EVALUACIÓN DIRECTOR (50%)', val: `${ficha.directorPuntos50} / 50 Pts` },
      { label: `ESTUDIANTES (50% - ${ficha.totalEstudiantesEvaluaron} est.)`, val: `${ficha.estudiantesPuntos50} / 50 Pts` },
      { label: 'TOTAL CONSOLIDADO (100 PTS)', val: `${ficha.puntajeFinal100} / 100 Pts` },
      { label: 'ESTADO DE RATIFICACIÓN', val: ficha.estadoRatificacion }
    ];

    consolidadoItems.forEach((sc, idx) => {
      const x = margin + idx * scoreColW;
      if (idx > 0) {
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.line(x, scoreY + 2, x, scoreY + scoreH - 2);
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(sc.label, x + scoreColW / 2, scoreY + 4.5, { align: 'center' });

      pdf.setFontSize(8);
      if (idx === 3) {
        const esRat = ficha.estadoRatificacion === 'RATIFICADO';
        pdf.setTextColor(esRat ? green.r : red.r, esRat ? green.g : red.g, esRat ? green.b : red.b);
      } else if (idx === 2) {
        pdf.setTextColor(purple.r, purple.g, purple.b);
      } else {
        pdf.setTextColor(dark.r, dark.g, dark.b);
      }
      pdf.text(sc.val, x + scoreColW / 2, scoreY + 10, { align: 'center' });
    });

    let currY = scoreY + scoreH + 4;

    // Componente 1: Evaluación del Director (Puntajes por Competencia)
    pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.rect(margin, currY, contentWidth, 5.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text('1. EVALUACIÓN DE LA DIRECCIÓN DE CARRERA (MÁXIMO 50 PUNTOS)', margin + 3, currY + 3.8);

    currY += 5.5;

    const dirW = contentWidth / 4;
    const dirSubscores = [
      { label: 'COMPETENCIA ACTITUDINAL', val: `${ficha.directorPuntajeActitudinal} Pts` },
      { label: 'COMPETENCIA PROCEDIMENTAL', val: `${ficha.directorPuntajeProcedimental} Pts` },
      { label: 'COMPETENCIA COGNITIVA', val: `${ficha.directorPuntajeCognitivo} Pts` },
      { label: 'SUBTOTAL DIRECTOR (50 PTS)', val: `${ficha.directorPuntos50} / 50 Pts` }
    ];

    pdf.setFillColor(255, 255, 255);
    pdf.rect(margin, currY, contentWidth, 9, 'FD');

    dirSubscores.forEach((ds, idx) => {
      const x = margin + idx * dirW;
      if (idx > 0) {
        pdf.setDrawColor(border.r, border.g, border.b);
        pdf.line(x, currY + 1.5, x, currY + 7.5);
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(ds.label, x + dirW / 2, currY + 3.5, { align: 'center' });

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(idx === 3 ? purple.r : dark.r, idx === 3 ? purple.g : dark.g, idx === 3 ? purple.b : dark.b);
      pdf.text(ds.val, x + dirW / 2, currY + 7.2, { align: 'center' });
    });

    currY += 12;

    // Componente 2: Evaluación de los Estudiantes por Áreas (Solo Valores)
    pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
    pdf.setDrawColor(border.r, border.g, border.b);
    pdf.rect(margin, currY, contentWidth, 5.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text(
      `2. EVALUACIÓN DE LOS ESTUDIANTES POR ÁREAS - SOLO VALORES (MÁXIMO 50 PUNTOS) · ${ficha.totalEstudiantesEvaluaron}/${ficha.totalEstudiantesMatriculados} (${ficha.estudiantesParticipacionPorcentaje}%)`,
      margin + 3,
      currY + 3.8
    );

    currY += 5.5;

    // Cabecera tabla de áreas estudiantes
    pdf.setFillColor(242, 244, 248);
    pdf.rect(margin, currY, contentWidth, 5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6);
    pdf.setTextColor(dark.r, dark.g, dark.b);
    pdf.text('#', margin + 3, currY + 3.5);
    pdf.text('DIMENSIÓN / ÁREA EVALUADA (UNITEPC)', margin + 12, currY + 3.5);
    pdf.text('PUNTAJE PROMEDIO', margin + 115, currY + 3.5, { align: 'center' });
    pdf.text('PUNTAJE MÁX.', margin + 148, currY + 3.5, { align: 'center' });
    pdf.text('PORCENTAJE', margin + 175, currY + 3.5, { align: 'center' });

    currY += 5;

    const areas = ficha.estudiantesPuntajePorAreas && ficha.estudiantesPuntajePorAreas.length > 0
      ? ficha.estudiantesPuntajePorAreas
      : [
          { areaCodigo: 'DOMINIO', areaNombre: 'Dominio de la Asignatura', puntajePromedio: 0, puntajeMaximo: 10, porcentaje: 0 },
          { areaCodigo: 'PLANIFICACION', areaNombre: 'Planificación de la Asignatura', puntajePromedio: 0, puntajeMaximo: 10, porcentaje: 0 },
          { areaCodigo: 'METODOLOGIA', areaNombre: 'Metodología de Enseñanza', puntajePromedio: 0, puntajeMaximo: 10, porcentaje: 0 },
          { areaCodigo: 'EVALUACION', areaNombre: 'Evaluación de Aprendizajes', puntajePromedio: 0, puntajeMaximo: 10, porcentaje: 0 },
          { areaCodigo: 'ACTITUD', areaNombre: 'Actitud Docente', puntajePromedio: 0, puntajeMaximo: 10, porcentaje: 0 }
        ];

    areas.forEach((area, aIdx) => {
      const rowH = 5.2;
      if (aIdx % 2 === 1) {
        pdf.setFillColor(252, 253, 254);
        pdf.rect(margin, currY, contentWidth, rowH, 'F');
      }
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.line(margin, currY + rowH, margin + contentWidth, currY + rowH);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`${aIdx + 1}`, margin + 3, currY + 3.6);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(area.areaNombre, margin + 12, currY + 3.6);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text(`${area.puntajePromedio.toFixed(1)} Pts`, margin + 115, currY + 3.6, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(`${area.puntajeMaximo.toFixed(1)} Pts`, margin + 148, currY + 3.6, { align: 'center' });

      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(`${area.porcentaje}%`, margin + 175, currY + 3.6, { align: 'center' });

      currY += rowH;
    });

    // Fila subtotal estudiantes
    pdf.setFillColor(238, 242, 250);
    pdf.rect(margin, currY, contentWidth, 5.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6);
    pdf.setTextColor(purple.r, purple.g, purple.b);
    pdf.text('SUBTOTAL EVALUACIÓN ESTUDIANTIL (50 PUNTOS):', margin + 12, currY + 3.8);
    pdf.text(`${ficha.estudiantesPuntos50} / 50 Pts (${ficha.estudiantesPromedioPorcentaje}%)`, margin + 148, currY + 3.8, { align: 'center' });

    currY += 8.5;

    // Observaciones y Retroalimentación del Director
    const tieneObsDir = Boolean(ficha.directorObservaciones?.trim());
    const tieneRetroDir = Boolean(ficha.directorRetroalimentacion?.trim());

    if (tieneObsDir || tieneRetroDir) {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      const boxH = (tieneObsDir && tieneRetroDir) ? 22 : 13;
      pdf.roundedRect(margin, currY, contentWidth, boxH, 1, 1, 'FD');

      let innerY = currY + 3.5;
      if (tieneObsDir) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5.5);
        pdf.setTextColor(purple.r, purple.g, purple.b);
        pdf.text('OBSERVACIONES DEL DIRECTOR DE CARRERA:', margin + 3, innerY);
        innerY += 3.5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        const lineasObs = pdf.splitTextToSize(ficha.directorObservaciones || '', contentWidth - 6);
        pdf.text(lineasObs.slice(0, 2), margin + 3, innerY);
        innerY += 5;
      }
      if (tieneRetroDir) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5.5);
        pdf.setTextColor(purple.r, purple.g, purple.b);
        pdf.text('OBSERVACIONES DEL DIRECTOR DE ACADÉMICA:', margin + 3, innerY);
        innerY += 3.5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        const lineasRetro = pdf.splitTextToSize(ficha.directorRetroalimentacion || '', contentWidth - 6);
        pdf.text(lineasRetro.slice(0, 2), margin + 3, innerY);
      }
      currY += boxH + 3.5;
    }

    // Observaciones de Terceros (Vicerrectores / Autoridades)
    if (ficha.observacionesTerceros && ficha.observacionesTerceros.length > 0) {
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      const totalObs = ficha.observacionesTerceros.length;
      const boxH = Math.min(totalObs * 9 + 5, 24);
      pdf.roundedRect(margin, currY, contentWidth, boxH, 1, 1, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('OBSERVACIONES DE AUTORIDADES INSTITUCIONALES (VICERRECTORADO / DIRECCIÓN):', margin + 3, currY + 3.5);

      let obsY = currY + 7;
      ficha.observacionesTerceros.slice(0, 3).forEach(ot => {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5.5);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        pdf.text(`${ot.usuarioNombre} (${ot.tituloFirma || ot.usuarioRol}):`, margin + 3, obsY);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(5.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        const line = pdf.splitTextToSize(ot.observacion, contentWidth - 6)[0];
        pdf.text(line, margin + 3, obsY + 3);
        obsY += 6.5;
      });
      currY += boxH + 3.5;
    }

    // Validaciones Multinivel con Respaldo PDF
    if (ficha.validacionesRoles && ficha.validacionesRoles.length > 0) {
      const vals = ficha.validacionesRoles;
      const boxH = Math.min(vals.length * 9 + 5, 28);
      pdf.setFillColor(lightBg.r, lightBg.g, lightBg.b);
      pdf.setDrawColor(border.r, border.g, border.b);
      pdf.roundedRect(margin, currY, contentWidth, boxH, 1, 1, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.5);
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.text('VALIDACIONES Y OBSERVACIONES MULTINIVEL (RESPALDOS PDF):', margin + 3, currY + 3.5);

      let valY = currY + 7;
      vals.slice(0, 3).forEach(v => {
        const rolLabel = v.nivelRol === 'DIRECTOR_CARRERA' ? 'Dir. Carrera' : (v.nivelRol === 'DIRECTOR_ACADEMICO' ? 'Dir. Académica' : 'Vicerrectorado');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5.5);
        pdf.setTextColor(dark.r, dark.g, dark.b);
        pdf.text(`${rolLabel} [${v.estado}]${v.usuarioNombre ? ' - ' + v.usuarioNombre : ''}:`, margin + 3, valY);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(5.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        const detalle = `${v.observacion || 'Sin observación'}${v.adjuntoPdfNombre ? ' | PDF: ' + v.adjuntoPdfNombre : ''}`;
        const line = pdf.splitTextToSize(detalle, contentWidth - 6)[0];
        pdf.text(line, margin + 3, valY + 3);
        valY += 6.5;
      });
      currY += boxH + 3.5;
    }

    // Base de Firmas Oficiales
    if (currY + 28 > pageHeight - 10) {
      pdf.addPage();
      currY = 25;
    } else {
      currY = Math.max(currY + 4, pageHeight - 40);
    }

    // Armar lista de firmantes: Docente, Director, y autoridades oficiales
    const firmas: { linea1: string; linea2: string }[] = [
      { linea1: 'FIRMA DEL DOCENTE EVALUADO', linea2: ficha.docenteNombre },
      { linea1: 'DIRECTOR DE CARRERA', linea2: ficha.directorCarreraNombre || ficha.directorEvaluadorNombre || 'Director de Carrera' }
    ];

    if (ficha.firmantesOficiales && ficha.firmantesOficiales.length > 0) {
      ficha.firmantesOficiales.forEach(fo => {
        firmas.push({
          linea1: (fo.tituloFirma || fo.rol).toUpperCase(),
          linea2: fo.nombreCompleto
        });
      });
    }

    const nFirmas = firmas.length;
    const colCount = nFirmas <= 3 ? nFirmas : 4;
    const fw = (contentWidth - (colCount - 1) * 6) / colCount;

    firmas.slice(0, 4).forEach((sig, idx) => {
      const fx = margin + idx * (fw + 6);
      pdf.setDrawColor(dark.r, dark.g, dark.b);
      pdf.setLineWidth(0.3);
      pdf.line(fx, currY + 12, fx + fw, currY + 12);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.5);
      pdf.setTextColor(dark.r, dark.g, dark.b);
      pdf.text(pdf.splitTextToSize(sig.linea1, fw)[0], fx + fw / 2, currY + 15.5, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(pdf.splitTextToSize(sig.linea2, fw)[0], fx + fw / 2, currY + 19, { align: 'center' });
    });

    const safeDoc = ficha.docenteNombre.replace(/\s+/g, '_').substring(0, 25);
    const safeMat = ficha.materiaCodigo.replace(/\s+/g, '_');
    pdf.save(`Ficha_Oficial_${safeDoc}_${safeMat}_${ficha.gestion}.pdf`);
    this.mostrarToast(`Ficha Oficial en PDF descargada exitosamente.`);
  }

  public imprimirFicha(): void {
    window.print();
  }

  public crearNuevoInstrumento(): void {
    this.limpiarFormularioInstrumento();
    this.modalCrearInstrumento.set(true);
  }

  public cerrarModalCrearInstrumento(): void {
    this.modalCrearInstrumento.set(false);
    this.mostrarPanelImportar.set(false);
  }

  public limpiarFormularioInstrumento(): void {
    const anio = new Date().getFullYear();
    const versionSiguiente = (this.instrumentos().length || 1) + 1;
    this.formInstId = null;
    this.modoEdicionInstrumento.set(false);
    this.formInstCodigo = `EVAL-DIR-${anio}-V${versionSiguiente}`;
    this.formInstTitulo = '';
    this.formInstDescripcion = 'Instrumento institucional de evaluación docente aplicado por Directores de Carrera y Administradores.';
    this.formInstEscalaMin = 1;
    this.formInstEscalaMax = 5;
    this.formInstPonerEnVigencia = false;
    this.formInstSecciones = [
      {
        codigo: 'SEC-1',
        nombre: 'Competencia Actitudinal',
        criterios: [
          { numero: '1', enunciado: '' }
        ]
      }
    ];
    this.textoImportarPreguntas = '';
    this.mostrarPanelImportar.set(false);
  }

  public clonarDesdeVigente(): void {
    const vigente = this.instrumentoVigente();
    if (!vigente) {
      this.mostrarToast('No hay un instrumento vigente disponible para clonar.');
      return;
    }

    this.evaluacionService.obtenerInstrumentoPorId(vigente.id).subscribe({
      next: full => {
        this.formInstId = null;
        this.modoEdicionInstrumento.set(false);
        this.formInstTitulo = `${full.titulo} (Nueva Versión)`;
        this.formInstCodigo = `${full.codigo}-V${(this.instrumentos().length || 1) + 1}`;
        this.formInstDescripcion = full.descripcion || '';
        this.formInstEscalaMin = full.escalaMin || 1;
        this.formInstEscalaMax = full.escalaMax || 5;
        this.formInstPonerEnVigencia = false;

        if (full.secciones && full.secciones.length > 0) {
          this.formInstSecciones = full.secciones.map((sec, sIdx) => ({
            codigo: sec.codigo || `SEC-${sIdx + 1}`,
            nombre: sec.nombre,
            descripcion: sec.descripcion,
            criterios: (sec.criterios || []).map((c, cIdx) => ({
              numero: c.numero || `${cIdx + 1}`,
              enunciado: c.enunciado
            }))
          }));
        }
        const total = this.totalCriteriosFormulario();
        this.mostrarToast(`Clonado desde ${full.codigo}: ${this.formInstSecciones.length} dimensiones y ${total} criterios precargados.`);
      },
      error: () => this.mostrarToast('Error al cargar criterios del test vigente.')
    });
  }

  public duplicarInstrumento(inst: EvaluacionInstrumento): void {
    this.evaluacionService.obtenerInstrumentoPorId(inst.id).subscribe({
      next: full => {
        this.formInstId = null;
        this.modoEdicionInstrumento.set(false);
        this.formInstTitulo = `${full.titulo} (Copia)`;
        this.formInstCodigo = `${full.codigo}-V${(this.instrumentos().length || 1) + 1}`;
        this.formInstDescripcion = full.descripcion || '';
        this.formInstEscalaMin = full.escalaMin || 1;
        this.formInstEscalaMax = full.escalaMax || 5;
        this.formInstPonerEnVigencia = false;

        if (full.secciones && full.secciones.length > 0) {
          this.formInstSecciones = full.secciones.map((sec, sIdx) => ({
            codigo: sec.codigo || `SEC-${sIdx + 1}`,
            nombre: sec.nombre,
            descripcion: sec.descripcion,
            criterios: (sec.criterios || []).map((c, cIdx) => ({
              numero: c.numero || `${cIdx + 1}`,
              enunciado: c.enunciado
            }))
          }));
        }
        this.modalCrearInstrumento.set(true);
        this.mostrarToast(`Instrumento duplicado en el formulario. Modifícalo y guárdalo.`);
      },
      error: () => this.mostrarToast('Error al obtener datos del instrumento para duplicar.')
    });
  }

  public agregarSeccion(): void {
    const secNum = this.formInstSecciones.length + 1;
    const nuevoCriterioNum = (this.totalCriteriosFormulario() + 1).toString();
    this.formInstSecciones.push({
      codigo: `SEC-${secNum}`,
      nombre: `Nueva Dimensión ${secNum}`,
      criterios: [
        { numero: nuevoCriterioNum, enunciado: '' }
      ]
    });
  }

  public eliminarSeccion(index: number): void {
    if (this.formInstSecciones.length <= 1) {
      this.mostrarToast('Debe existir al menos una dimensión o sección.');
      return;
    }
    this.formInstSecciones.splice(index, 1);
    this.renumerarCriterios();
  }

  public agregarCriterio(secIndex: number): void {
    const sec = this.formInstSecciones[secIndex];
    if (!sec) return;
    const nuevoNum = (this.totalCriteriosFormulario() + 1).toString();
    sec.criterios.push({
      numero: nuevoNum,
      enunciado: ''
    });
  }

  public eliminarCriterio(secIndex: number, critIndex: number): void {
    const sec = this.formInstSecciones[secIndex];
    if (!sec) return;
    if (sec.criterios.length <= 1 && this.formInstSecciones.length <= 1) {
      this.mostrarToast('Debe existir al menos un criterio o pregunta en el test.');
      return;
    }
    sec.criterios.splice(critIndex, 1);
    this.renumerarCriterios();
  }

  public renumerarCriterios(): void {
    let globalOrden = 1;
    for (const sec of this.formInstSecciones) {
      for (const crit of sec.criterios) {
        crit.numero = (globalOrden++).toString();
      }
    }
  }

  public parsearTextoImportado(): void {
    const texto = this.textoImportarPreguntas.trim();
    if (!texto) {
      this.mostrarToast('Por favor escribe o pega el texto con las preguntas antes de procesar.');
      return;
    }

    const lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    const secciones: FormSeccionItem[] = [];
    let seccionActual: FormSeccionItem | null = null;
    let contadorCriterios = 0;

    for (const linea of lineas) {
      const matchCorchetes = linea.match(/^\[(.*?)\]$/);
      const matchDimension = linea.match(/^(?:DIMENSI[OÓ]N|COMPETENCIA|SECCI[OÓ]N|ÁREA|DIMENSION)\s*(?:\d+)?\s*[:\-–—]?\s*(.*)$/i);

      if (matchCorchetes || matchDimension) {
        const nombreSec = matchCorchetes ? matchCorchetes[1].trim() : (matchDimension![1].trim() || linea);
        seccionActual = {
          codigo: `SEC-${secciones.length + 1}`,
          nombre: nombreSec,
          criterios: []
        };
        secciones.push(seccionActual);
        continue;
      }

      const matchNumero = linea.match(/^(\d+)[\.\)\-\s]\s*(.*)$/);
      const matchVineta = linea.match(/^[\*\-•]\s*(.*)$/);

      let numero = '';
      let enunciado = '';

      if (matchNumero) {
        numero = matchNumero[1];
        enunciado = matchNumero[2].trim();
      } else if (matchVineta) {
        contadorCriterios++;
        numero = contadorCriterios.toString();
        enunciado = matchVineta[1].trim();
      } else {
        if (seccionActual && linea.length > 5) {
          contadorCriterios++;
          numero = contadorCriterios.toString();
          enunciado = linea;
        } else {
          seccionActual = {
            codigo: `SEC-${secciones.length + 1}`,
            nombre: linea,
            criterios: []
          };
          secciones.push(seccionActual);
          continue;
        }
      }

      if (enunciado) {
        if (!seccionActual) {
          seccionActual = {
            codigo: 'SEC-1',
            nombre: 'Competencia General',
            criterios: []
          };
          secciones.push(seccionActual);
        }
        contadorCriterios++;
        if (!numero) numero = contadorCriterios.toString();
        seccionActual.criterios.push({ numero, enunciado });
      }
    }

    if (secciones.length === 0 || secciones.every(s => s.criterios.length === 0)) {
      this.mostrarToast('No se pudieron extraer criterios válidos. Revisa el formato del texto.');
      return;
    }

    this.formInstSecciones = secciones;
    this.renumerarCriterios();
    this.mostrarPanelImportar.set(false);
    const totalCrit = this.totalCriteriosFormulario();
    this.mostrarToast(`Se procesaron exitosamente ${secciones.length} dimensiones y ${totalCrit} criterios.`);
  }

  public onArchivoImportarSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      if (content) {
        this.textoImportarPreguntas = content;
        this.parsearTextoImportado();
      }
    };
    reader.readAsText(file);
  }

  public guardarNuevoInstrumento(): void {
    if (!this.formInstTitulo.trim()) {
      this.mostrarToast('El título del instrumento es obligatorio.');
      return;
    }
    if (!this.formInstCodigo.trim()) {
      this.mostrarToast('El código identificador es obligatorio.');
      return;
    }
    if (this.formInstSecciones.length === 0) {
      this.mostrarToast('Debes incluir al menos una dimensión o sección.');
      return;
    }

    for (const sec of this.formInstSecciones) {
      if (!sec.nombre.trim()) {
        this.mostrarToast('Todas las dimensiones deben tener un nombre.');
        return;
      }
      if (!sec.criterios || sec.criterios.length === 0) {
        this.mostrarToast(`La dimensión '${sec.nombre}' no tiene ningún criterio.`);
        return;
      }
      for (const crit of sec.criterios) {
        if (!crit.enunciado.trim()) {
          this.mostrarToast(`Existe un criterio sin enunciado en '${sec.nombre}'.`);
          return;
        }
      }
    }

    const payload: any = {
      id: this.formInstId,
      codigo: this.formInstCodigo.trim().toUpperCase(),
      titulo: this.formInstTitulo.trim(),
      descripcion: this.formInstDescripcion.trim(),
      estado: this.formInstPonerEnVigencia ? 'VIGENTE' : 'BORRADOR',
      escalaMin: Number(this.formInstEscalaMin) || 1,
      escalaMax: Number(this.formInstEscalaMax) || 5,
      secciones: this.formInstSecciones.map((sec, sIdx) => ({
        id: sec.id,
        codigo: (sec.codigo || `SEC-${sIdx + 1}`).trim().toUpperCase(),
        nombre: sec.nombre.trim(),
        descripcion: sec.descripcion,
        orden: sIdx + 1,
        criterios: sec.criterios.map((c, cIdx) => ({
          id: c.id,
          numero: c.numero || `${cIdx + 1}`,
          enunciado: c.enunciado.trim(),
          orden: cIdx + 1
        }))
      }))
    };

    this.guardandoInstrumento.set(true);
    this.evaluacionService.guardarInstrumento(payload).subscribe({
      next: guardado => {
        this.guardandoInstrumento.set(false);
        this.cerrarModalCrearInstrumento();
        this.mostrarToast(`Instrumento '${guardado.titulo}' (${guardado.codigo}) guardado con éxito con ${guardado.totalCriterios} indicadores.`);
        this.cargarTodosInstrumentos();
        if (this.formInstPonerEnVigencia) {
          this.cargarInstrumentoVigente();
        }
      },
      error: err => {
        this.guardandoInstrumento.set(false);
        const msg = err.error?.message || err.message || 'Error al guardar el instrumento';
        this.mostrarToast(msg);
        console.error(err);
      }
    });
  }

  public obtenerIniciales(nombre: string): string {
    if (!nombre) return 'D';
    return nombre.split(' ')
      .filter(p => p.length > 0)
      .slice(0, 2)
      .map(p => p[0].toUpperCase())
      .join('');
  }

  private mostrarToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(null), 4000);
  }

  /** Convierte el formato visual II-2026 al formato de gestión que usa SEA: 2-2026. */
  private gestionParaSea(): string {
    const gestion = this.storage.gestionActiva();
    const coincidencia = gestion.match(/^(I|II)-(\d{4})$/);
    if (!coincidencia) return gestion;
    return `${coincidencia[1] === 'II' ? '2' : '1'}-${coincidencia[2]}`;
  }

  /**
   * Determina si un grupo corresponde a docencia teórica (TA / T*).
   * Los grupos prácticos (PA, PL, PR, PS, etc.) están excluidos de este módulo de evaluación.
   */
  private esGrupoTeorico(g: GroupItem): boolean {
    if (!g) return false;
    const classType = (g.classType || '').trim().toUpperCase();
    if (classType) {
      if (classType.startsWith('P')) return false;
      if (classType.startsWith('T')) return true;
    }
    const code = (g.code || '').trim().toUpperCase();
    if (code) {
      if (code.startsWith('P')) return false;
      if (code.startsWith('T')) return true;
    }
    return true;
  }
}
