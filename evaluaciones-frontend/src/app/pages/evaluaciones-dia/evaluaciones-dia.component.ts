import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable, of, throwError, Subscription, firstValueFrom } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import { jsPDF } from 'jspdf';
import { UnitepcGatewayService } from '../../core/services/unitepc-gateway.service';
import { AuthService } from '../../core/services/auth.service';
import { RolExamenPersistedItem, MapeoEstudianteExamen } from '../../core/services/evaluaciones-db.service';
import { 
  EstudiantesGatewayService, 
  EstudianteInscrito 
} from '../../core/services/estudiantes-gateway.service';
import { BranchOffice, Campus, Career, Course, GroupStudentItem, estaEstudianteHabilitadoPorFinanzas, tieneAutorizacionFinancieraVigente } from '../../core/models/unitepc-gateway.models';
import { VarianteCompilada } from '../../core/services/examen-macro-generator.service';
import { GeneracionTypstService } from '../../core/services/generacion-typst.service';
import { DocumentoExamen } from '../../core/models/generacion-typst.model';
import {
  BancoPreguntasService,
  BancoPreguntasResponse,
  DiagnosticoBancoItem,
  DiagnosticoBancosResponse,
  ReparacionBancosResponse
} from '../../core/services/banco-preguntas.service';
import {
  RolExamenService,
  RolExamenResponse,
  AuditoriaRolExamen,
  ConciliacionEntregaResponse,
  ConsultaCuotasEstudianteResponse,
  EstudianteRezagadoDto
} from '../../core/services/rol-examen.service';
import { CartillasOmrService, PreparacionCartillasOmr, CartillaOmr } from '../../core/services/cartillas-omr.service';
import { ConfiguracionEvaluacionesService } from '../../core/services/configuracion-evaluaciones.service';
import { DocumentoSinCartilla, ExamenSinCartillaService, NotaDocente as NotaDocenteSinCartilla } from '../../core/services/examen-sin-cartilla.service';
import { AgendarReprogramacionModalComponent } from '../../shared/components/agendar-reprogramacion-modal/agendar-reprogramacion-modal.component';
import {
  CalificacionOmrResponse,
  AnulacionPreguntaOmr,
  PatronCalificadoResponse,
  PatronCalificadoVariante,
  AjustarCalificacionOmrRequest,
  OmrJobResponse,
  OmrLecturaResponse,
  OmrProcesamientoService,
  VarianteVinculada,
  ResumenVariantesVinculadas,
  CorregirClavePatronRequest,
  CorregirClavePatronResponse,
  RecalificarOmrRequest,
  ReprogramacionOmrRequest,
  EstudianteNominaOmr
} from '../../core/services/omr-procesamiento.service';
import {
  GeneracionTypstRequest,
  GeneracionTypstResultado,
  GeneracionColaResponse,
  ConfiguracionGeneracion,
  GeneracionTypstVariante,
  GeneracionHistorialItem
} from '../../core/models/generacion-typst.model';
import { UiFeedbackService } from '../../core/services/ui-feedback.service';
import { CampusCarrerasService, CarreraCampusAsignada } from '../../core/services/campus-carreras.service';
import {
  SincronizacionSeaService,
  SincronizacionNotasSeaReporte,
  EstudianteSincronizadoDetalle
} from '../../core/services/sincronizacion-sea.service';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker-4.10.38.min.mjs';
}

export type EtapaEvaluacion = 'Programado' | 'Validado' | 'Verificado' | 'Generado' | 'Impreso' | 'Entregado' | 'Devuelto' | 'Pendiente de notas' | 'Calificado' | 'Confirmado';

export interface StepDef {
  key: EtapaEvaluacion;
  label: string;
  icon: string;
}

export interface EvaluacionItemUI extends RolExamenPersistedItem {
  etapa: EtapaEvaluacion;
  hora: string;
  duracionMinutos?: number;
  nombreArchivoExcel?: string;
  hashEncriptacion?: string;
  variantesGeneradas?: number;
  bancoPreguntasCargado?: boolean;
  requiereVerificacion?: boolean;
  estadoVerificacion?: 'PENDIENTE' | 'VERIFICADO' | 'DEVUELTO' | null;
  origenBancoSegundaInstancia?: 'FINAL_HEREDADO' | 'NUEVO' | null;
  puedeAutoHeredarFinal?: boolean;
  cantidadDevoluciones?: number;
  verificadoPor?: string;
  fechaVerificacion?: string;
  fueRestablecido?: boolean;
  estadoPrevioRestablecimiento?: EtapaEvaluacion;
  motivoRestablecimiento?: string;
  fechaRestablecimiento?: string;
  usuarioRestablecimiento?: string;
  auditoria?: AuditoriaRolExamen[];
  bitacora?: {
    estado: string;
    fechaHora: string;
    usuario: string;
    detalle: string;
  }[];
  sincronizadoSea?: boolean;
  fechaSincronizacionSea?: string;
  sincronizadoSeaPor?: string;
  sincronizacionSeaResultado?: string;
  snapshotEntregaEstudiantesJson?: string;
  conciliacionDevolucionJson?: string;
  cantidadRezagados?: number;
  tieneRezagados?: boolean;
}

type ColumnaOrdenEvaluaciones = 'materia' | 'docente' | 'parcial' | 'fechaHora' | 'modalidad' | 'etapa';

interface SalaVirtualOperacion {
  id: string;
  rolExamenId: string;
  codigoSala: string;
  tokenGrupo?: string;
  estado: string;
  duracionMinutos: number;
  graciaIngresoMinutos?: number;
  iniciadaEn?: string;
  terminaEn?: string;
  participantes: { codigoEstudiante: string; nombreEstudiante: string; estado: string }[];
}

interface AccesoVirtualGenerado {
  codigoEstudiante: string;
  nombreEstudiante: string;
  token: string;
}

interface SalaVirtualCreada {
  sala: SalaVirtualOperacion;
  accesos: AccesoVirtualGenerado[];
  tokenGrupo?: string;
}

interface TokenGrupoVirtual {
  codigoSala: string;
  tokenGrupo: string;
}

interface ResultadoVirtual {
  intentoId: string;
  codigoEstudiante: string;
  nombreEstudiante: string;
  letraVariante?: string;
  estado: string;
  aciertos?: number;
  notaSobre30?: string;
  notaSobre100?: string;
  enviadoEn?: string;
  respuestas: { numeroPregunta: number; reactivoId: number; respuesta: string; guardadaEn?: string }[];
}

interface CampusDisponible extends Campus {
  branchOfficeCode: string;
}

/**
 * Componente: Lista de Evaluaciones con generación y archivos oficiales.
 * @author Ariel Camara / XpertiFlow
 */
@Component({
  selector: 'sea-evaluaciones-dia',
  standalone: true,
  imports: [CommonModule, FormsModule, AgendarReprogramacionModalComponent],
  template: `
    <div class="space-y-6">
      
      <!-- Cabecera de Página -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2.5">
            <div class="h-10 w-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center border border-purple-200 shadow-2xs">
              <i class="pi pi-clipboard text-xl"></i>
            </div>
            <div>
              <h2 class="text-2xl font-black tracking-tight text-foreground">Lista de Evaluaciones</h2>
            </div>
          </div>
          <p class="text-xs text-muted-foreground mt-1">
            Gestión y seguimiento de exámenes: {{ configuracionParcialActual().totalPreguntas }} preguntas
            ({{ configuracionParcialActual().facil }} fáciles, {{ configuracionParcialActual().medio }} medias y
            {{ configuracionParcialActual().dificil }} difíciles) y exportación oficial.
          </p>
        </div>

        <div class="flex items-center gap-2">
          @if (!esConsultaAcademica()) {
            <button
              (click)="abrirSupervisionCola()"
              title="Supervisar cola de generación"
              aria-label="Supervisar cola de generación"
              class="h-10 w-10 rounded-xl bg-card border border-purple-200 text-purple-700 hover:bg-purple-50 flex items-center justify-center shadow-xs transition-colors cursor-pointer">
              <i class="pi pi-list-check text-base"></i>
            </button>
          }
          @if (esConsultaAcademica()) {
            <span class="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-indigo-800">
              <i class="pi pi-eye"></i> {{ esVicerrector() ? 'Consulta por sede' : 'Consulta de su alcance' }}
            </span>
          }
          <button 
            (click)="abrirModalReporteDiario()"
            class="bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 hover:to-indigo-800 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer">
            <i class="pi pi-print"></i>
            <span>Generar reporte PDF (diario)</span>
          </button>

          <button 
            (click)="generarActaConsolidadaMateriasConRegularizaciones()"
            class="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer"
            title="Generar Acta Oficial con las materias que tuvieron cambios en el número de habilitados al devolver">
            <i class="pi pi-file-check"></i>
            <span>Acta de Regularizaciones (Devolución)</span>
            @if (totalMateriasConRegularizaciones() > 0) {
              <span class="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-900 text-white font-mono font-bold">
                {{ totalMateriasConRegularizaciones() }}
              </span>
            }
          </button>

          @if (puedeConsultarCuotas()) {
            <button 
              (click)="abrirModalConsultaCuotas()"
              class="bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 shadow-xs transition-transform hover:scale-102 cursor-pointer"
              title="Consultar cuotas canceladas y estado de habilitación de un estudiante por código">
              <i class="pi pi-search"></i>
              <span>Consultar Cuotas Estudiante</span>
            </button>
          }

          @if (esAdministradorSistema()) {
            <button
              (click)="abrirDiagnosticoBancos()"
              class="bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs py-2.5 px-3.5 rounded-xl flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              title="Diagnóstico y reparación controlada de bancos con desfase de cifrado (solo Administrador)">
              <i class="pi pi-wrench"></i>
              <span>Diagnóstico Bancos</span>
            </button>
          }
        </div>
      </div>

      <!-- Barra de Filtros Superiores -->
      <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
        
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
          
          @if (esEvaluacionesPorCampus()) {
            <!-- El personal de evaluaciones trabaja sobre un campus y sus carreras. -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-building text-primary text-[10px]"></i> Campus
              </label>
              <select
                [ngModel]="todosCampusesSeleccionados() ? campusTodosCodigo : (campusSeleccionado() ? campusKey(campusSeleccionado()!) : '')"
                (ngModelChange)="onCampusChange($event)"
                [disabled]="cargando() || cargandoCampus() || !campuses().length"
                class="w-full bg-muted/70 border border-border rounded-xl px-2.5 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary disabled:opacity-50">
                @if (campuses().length > 1) {
                  <option [value]="campusTodosCodigo">Todos los campus ({{ campuses().length }})</option>
                }
                @for (campus of campuses(); track campusKey(campus)) {
                  <option [value]="campusKey(campus)">{{ campus.name }}{{ campus.code ? ' (' + campus.code + ')' : '' }}</option>
                }
              </select>
            </div>
          } @else {
            <!-- Sede institucional para administradores, responsables y demás perfiles. -->
            <div>
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                <i class="pi pi-building text-primary text-[10px]"></i> Sede
              </label>
              <select
                [ngModel]="sedeSeleccionada()?.code"
                (ngModelChange)="onSedeChange($event)"
                [disabled]="cargando() || !sedes().length"
                class="w-full bg-muted/70 border border-border rounded-xl px-2.5 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
                @for (sede of sedes(); track sede.branchOfficeId) {
                  <option [value]="sede.code">{{ sede.name }} ({{ sede.code }})</option>
                }
              </select>
            </div>
          }

          <!-- Carrera disponible dentro del campus seleccionado -->
          <div class="lg:col-span-2">
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-graduation-cap text-primary text-[10px]"></i> Carrera
            </label>
            <select 
              [ngModel]="todasCarrerasSeleccionadas() ? carreraTodasCodigo : (carreraSeleccionada()?.careerCode || '')"
              (ngModelChange)="onCarreraChange($event)"
              [disabled]="cargandoCarreras()"
              class="w-full bg-muted/70 border border-border rounded-xl px-2.5 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary disabled:opacity-50">
              @if (puedeListarTodasLasCarreras()) {
                <option [value]="carreraTodasCodigo">
                  {{ esEvaluacionesPorCampus() ? 'Todas las carreras del campus' : 'Todas las carreras de la sede' }}
                </option>
              }
              @for (carrera of carreras(); track carrera.careerId) {
                <option [value]="carrera.careerCode">{{ carrera.careerName }} ({{ carrera.careerCode }})</option>
              }
            </select>
          </div>

          <!-- Parcial (Default: 1er Parcial) -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-bookmark text-primary text-[10px]"></i> Parcial
            </label>
            <select 
              [(ngModel)]="filtroParcial"
              (ngModelChange)="cambiarFiltroParcial($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-2.5 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
              <option value="Todos">Todos los Parciales</option>
              <option value="1er Parcial">1er Parcial</option>
              <option value="2do Parcial">2do Parcial</option>
              <option value="Final">Examen Final</option>
              <option value="2da Instancia">2da Instancia</option>
            </select>
          </div>

          <!-- Tipo de examen -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-desktop text-primary text-[10px]"></i> Tipo de examen
            </label>
            <select 
              [(ngModel)]="filtroModalidad"
              (ngModelChange)="cambiarFiltroModalidad($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-2.5 py-2 text-xs font-bold text-foreground outline-none cursor-pointer focus:border-primary">
              <option value="Todos">Todas</option>
              <option value="PRESENCIAL_CARTILLA">Con Cartilla</option>
              <option value="PRESENCIAL_SIN_CARTILLA">Sin Cartilla</option>
              <option value="VIRTUAL">Virtual</option>
            </select>
          </div>

          <!-- Fecha Inicio (por defecto: hoy) -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-calendar text-primary text-[10px]"></i> Fecha Inicio
            </label>
            <input 
              type="date" 
              [(ngModel)]="filtroFechaInicio" 
              (ngModelChange)="cambiarFiltroFechaInicio($event)"
              class="w-full bg-muted/70 border border-border rounded-xl px-2 py-1.5 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
          </div>

          <!-- Fecha Fin (por defecto: hoy; esta fecha se usa en la planilla diaria) -->
          <div>
            <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
              <i class="pi pi-calendar-plus text-primary text-[10px]"></i> Fecha Fin
            </label>
            <div class="flex items-center gap-1">
              <input 
                type="date" 
                [(ngModel)]="filtroFechaFin" 
                (ngModelChange)="cambiarFiltroFechaFin($event)"
                class="w-full bg-muted/70 border border-border rounded-xl px-2 py-1.5 text-xs font-mono font-bold text-foreground outline-none focus:border-primary">
              <button 
                (click)="limpiarFiltros()" 
                title="Restablecer Filtros a Hoy"
                class="bg-muted hover:bg-border text-muted-foreground p-2 rounded-xl text-xs transition-colors shrink-0 cursor-pointer">
                <i class="pi pi-filter-slash"></i>
              </button>
            </div>
          </div>

        </div>

        <!-- Búsqueda General -->
        <div>
          <div class="relative">
            <input 
              type="text" 
              [(ngModel)]="busquedaTexto" 
              (ngModelChange)="cambiarBusqueda($event)"
              placeholder="Buscar evaluación por código, materia, docente o aula..."
              class="w-full bg-muted/70 border border-border rounded-xl pl-9 pr-8 py-2.5 text-xs font-medium text-foreground outline-none focus:border-primary shadow-2xs">
            <i class="pi pi-search absolute left-3 top-3 text-muted-foreground text-xs"></i>
            @if (busquedaTexto) {
              <button (click)="busquedaTexto = ''; actualizarFiltros()" class="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground text-xs cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            }
          </div>
        </div>

        <!-- Filtro de Etapa Actual -->
        <div class="pt-3 border-t border-border flex flex-wrap items-center gap-1.5">
          <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mr-2">ETAPA ACTUAL:</span>
          
          <button 
            [class]="estadosSeleccionados().length === 0 ? 'bg-purple-700 text-white font-black shadow-2xs' : 'bg-muted text-foreground hover:bg-muted/80 font-bold'"
            (click)="seleccionarTodosLosEstados()"
            class="px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer">
            Todos
          </button>

          @for (etapa of listaEtapas; track etapa) {
            <button 
              [class]="isEstadoSeleccionado(etapa) ? 'bg-purple-700 text-white font-black shadow-2xs ring-2 ring-purple-300' : 'bg-muted text-foreground hover:bg-muted/80 font-bold'"
              (click)="toggleEstadoFiltro(etapa)"
              class="px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer">
              {{ etapa }}
            </button>
          }

          <span class="h-4 w-px bg-border mx-1"></span>
          <button
            type="button"
            (click)="toggleSoloConRezagados()"
            [class]="soloConRezagados() ? 'bg-amber-600 text-white font-black shadow-2xs ring-2 ring-amber-300' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 font-bold'"
            class="px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
            title="Filtrar únicamente evaluaciones que tuvieron estudiantes reprogramados">
            <i class="pi pi-user-plus text-[11px]"></i>
            <span>Con Reprogramados</span>
            @if (totalEvaluacionesConRezagados() > 0) {
              <span class="px-1.5 py-0.2 rounded-full text-[10px] font-black"
                    [class]="soloConRezagados() ? 'bg-white/25 text-white' : 'bg-amber-200 text-amber-950'">
                {{ totalEvaluacionesConRezagados() }}
              </span>
            }
          </button>

          <button
            type="button"
            (click)="toggleSoloConAgendaReprogramada()"
            [class]="soloConAgendaReprogramada() ? 'bg-sky-600 text-white font-black shadow-2xs ring-2 ring-sky-300' : 'bg-sky-50 text-sky-900 border border-sky-200 hover:bg-sky-100 font-bold'"
            class="px-3.5 py-1 rounded-full text-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
            title="Filtrar evaluaciones que tienen examen reprogramado agendado por Dirección de Carrera">
            <i class="pi pi-calendar-clock text-[11px]"></i>
            <span>Agenda Reprogramados</span>
            @if (totalEvaluacionesConAgendaReprogramada() > 0) {
              <span class="px-1.5 py-0.2 rounded-full text-[10px] font-black"
                    [class]="soloConAgendaReprogramada() ? 'bg-white/25 text-white' : 'bg-sky-200 text-sky-950'">
                {{ totalEvaluacionesConAgendaReprogramada() }}
              </span>
            }
          </button>
        </div>

      </div>

      <!-- Tabla Principal de Evaluaciones -->
      <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
        
        @if (cargando()) {
          <div class="p-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
            <i class="pi pi-spin pi-spinner text-3xl text-primary"></i>
            <span class="text-xs font-bold">Consultando evaluaciones en la Base de Datos...</span>
          </div>
        } @else if (evaluacionesFiltradas().length === 0) {
          <div class="p-16 text-center space-y-3">
            <div class="h-16 w-16 rounded-2xl bg-muted text-muted-foreground/60 flex items-center justify-center mx-auto text-2xl border border-border">
              <i class="pi pi-inbox"></i>
            </div>
            <div class="max-w-md mx-auto space-y-1">
              <h3 class="text-sm font-black text-foreground">No hay evaluaciones para los filtros seleccionados</h3>
              <p class="text-xs text-muted-foreground">
                No se encontraron exámenes para el rango {{ filtroFechaInicio }} al {{ filtroFechaFin }} ({{ filtroParcial }}).
              </p>
            </div>
            <div class="pt-2">
              <button 
                (click)="mostrarTodasLasFechas()" 
                class="px-4 py-2 bg-muted hover:bg-border text-xs font-bold rounded-xl text-foreground inline-flex items-center gap-1.5 cursor-pointer">
                <i class="pi pi-calendar"></i>
                <span>Ver todas las fechas programadas</span>
              </button>
            </div>
          </div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-border bg-muted/40 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                  <th class="p-3.5 min-w-[200px]" [attr.aria-sort]="atributoOrden('materia')"><button type="button" (click)="ordenarPor('materia')" [title]="tituloOrden('materia')" class="inline-flex items-center gap-1.5 cursor-pointer hover:text-primary transition-colors">Materia / Grupo <i class="pi text-[10px]" [class]="iconoOrden('materia')"></i></button></th>
                  <th class="p-3.5" [attr.aria-sort]="atributoOrden('docente')"><button type="button" (click)="ordenarPor('docente')" [title]="tituloOrden('docente')" class="inline-flex items-center gap-1.5 cursor-pointer hover:text-primary transition-colors">Docente Titular <i class="pi text-[10px]" [class]="iconoOrden('docente')"></i></button></th>
                  <th class="p-3.5 text-center" [attr.aria-sort]="atributoOrden('parcial')"><button type="button" (click)="ordenarPor('parcial')" [title]="tituloOrden('parcial')" class="inline-flex items-center gap-1.5 cursor-pointer hover:text-primary transition-colors">Parcial <i class="pi text-[10px]" [class]="iconoOrden('parcial')"></i></button></th>
                  <th class="p-3.5" [attr.aria-sort]="atributoOrden('fechaHora')"><button type="button" (click)="ordenarPor('fechaHora')" [title]="tituloOrden('fechaHora')" class="inline-flex items-center gap-1.5 cursor-pointer hover:text-primary transition-colors">Fecha / Hora <i class="pi text-[10px]" [class]="iconoOrden('fechaHora')"></i></button></th>
                  <th class="p-3.5 text-center" [attr.aria-sort]="atributoOrden('modalidad')"><button type="button" (click)="ordenarPor('modalidad')" [title]="tituloOrden('modalidad')" class="inline-flex items-center gap-1.5 cursor-pointer hover:text-primary transition-colors">Modalidad <i class="pi text-[10px]" [class]="iconoOrden('modalidad')"></i></button></th>
                  <th class="p-3.5 text-center min-w-[310px]" [attr.aria-sort]="atributoOrden('etapa')"><button type="button" (click)="ordenarPor('etapa')" [title]="tituloOrden('etapa')" class="inline-flex items-center gap-1.5 cursor-pointer hover:text-primary transition-colors">Flujo de Estados <i class="pi text-[10px]" [class]="iconoOrden('etapa')"></i></button></th>
                  <th class="p-3.5 text-center min-w-[108px]">
                    <span class="inline-flex items-center gap-1.5"><i class="pi pi-id-card text-[11px] text-teal-600"></i>Marcas OMR</span>
                  </th>
                  <th class="p-3.5 text-center">Documentos</th>
                  <th class="p-3.5 text-center min-w-[110px]">Acciones</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border">
                @for (item of evaluacionesFiltradas(); track item.id) {
                  <tr class="hover:bg-muted/20 transition-colors">
                    
                    <!-- Materia / Grupo -->
                    <td class="p-3.5">
                      <div class="flex items-center gap-2 mb-1">
                        <span class="bg-blue-100 text-blue-700 font-mono font-black text-[10px] px-2 py-0.5 rounded-md shadow-2xs">
                          {{ item.codigo }}
                        </span>
                        <span class="font-black text-foreground text-xs">{{ item.materia }}</span>
                      </div>
                      <div class="text-[10px] text-muted-foreground font-medium">
                        {{ carreraSeleccionada()?.careerName || item.carreraNombre }} · Sem. {{ item.semestre }}° · <strong>{{ item.grupo }}</strong>
                      </div>
                      @if (item.modalidad !== 'PRESENCIAL_SIN_CARTILLA') {
                        @if (bancoPreguntasCargado(item)) {
                          @if (item.requiereVerificacion) {
                            @if (item.estadoVerificacion === 'VERIFICADO') {
                              <span class="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-700" title="Banco de preguntas verificado y aprobado">
                                <i class="pi pi-check-circle text-[9px]"></i> Banco verificado
                              </span>
                            } @else if (item.estadoVerificacion === 'DEVUELTO') {
                              <span class="mt-1 inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[9px] font-black uppercase text-rose-800 shadow-2xs"
                                    [title]="'Banco devuelto con observaciones por el verificador (' + (item.cantidadDevoluciones || 1) + ' vez/veces observado)'">
                                <i class="pi pi-exclamation-triangle text-[9px] text-rose-600"></i>
                                Devuelto con observaciones@if (item.cantidadDevoluciones && item.cantidadDevoluciones > 0) {
                                  <span class="ml-1 rounded-full bg-rose-200 text-rose-900 px-1.5 py-0.2 text-[8px] font-black">
                                    {{ item.cantidadDevoluciones }} {{ item.cantidadDevoluciones === 1 ? 'vez' : 'veces' }}
                                  </span>
                                }
                              </span>
                            } @else {
                              <span class="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-black uppercase text-amber-700" title="Banco validado, pendiente de revisión por el verificador">
                                <i class="pi pi-clock text-[9px]"></i> Pendiente de verificación
                              </span>
                              @if (item.cantidadDevoluciones && item.cantidadDevoluciones > 0) {
                                <span class="mt-0.5 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.2 text-[8px] font-bold text-amber-900" title="Reingresado con correcciones tras devolución previa">
                                  <i class="pi pi-history text-[8px]"></i> Reingresado ({{ item.cantidadDevoluciones }} {{ item.cantidadDevoluciones === 1 ? 'previa' : 'previas' }})
                                </span>
                              }
                            }
                          } @else {
                            <span class="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-700" title="Este examen ya tiene un banco de preguntas cargado">
                              <i class="pi pi-check-circle text-[9px]"></i> Banco cargado
                            </span>
                          }
                        } @else if (item.puedeAutoHeredarFinal) {
                          <span class="mt-1 inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-black uppercase text-indigo-700" title="El Examen Final ya tiene banco verificado: podés generar directo">
                            <i class="pi pi-check-circle text-[9px]"></i> Banco Final listo
                          </span>
                        } @else {
                          <span class="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-black uppercase text-amber-700" title="Este examen todavía no tiene un banco de preguntas cargado">
                            <i class="pi pi-exclamation-circle text-[9px]"></i> Sin banco
                          </span>
                        }
                      }
                      @if (item.tieneRezagados) {
                        <button
                          type="button"
                          (click)="abrirModalDetalleRezagados(item)"
                          class="mt-1 ml-1 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 text-[9px] font-black uppercase text-amber-900 cursor-pointer transition-colors shadow-2xs"
                          title="Ver nómina de estudiantes con examen reprogramado">
                          <i class="pi pi-users text-[9px] text-amber-700"></i>
                          <span>{{ item.cantidadRezagados || 1 }} {{ (item.cantidadRezagados || 1) === 1 ? 'Reprogramado' : 'Reprogramados' }}</span>
                        </button>
                      }
                      @if ((item.cantidadReprogramadosAgendados || 0) > 0) {
                        <button
                          type="button"
                          (click)="abrirModalAgendarReprogramacion(item)"
                          class="mt-1 ml-1 inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 hover:bg-sky-100 px-2 py-0.5 text-[9px] font-black uppercase text-sky-900 cursor-pointer transition-colors shadow-2xs"
                          title="Ver o gestionar agenda de reprogramación registrada por Dirección de Carrera">
                          <i class="pi pi-calendar-clock text-[9px] text-sky-700"></i>
                          <span>Agendado: {{ item.proximaFechaReprogramada }} ({{ item.cantidadReprogramadosAgendados }})</span>
                        </button>
                      }
                    </td>

                    <!-- Docente -->
                    <td class="p-3.5">
                      <div class="font-bold text-foreground text-[11px]">{{ item.docenteNombre }}</div>
                      @if (item.docenteCI) {
                        <div class="text-[10px] font-mono text-muted-foreground">CI: {{ item.docenteCI }}</div>
                      }
                    </td>

                    <!-- Parcial -->
                    <td class="p-3.5 text-center">
                      <div class="flex flex-col items-center gap-1">
                        <span class="bg-purple-100 text-purple-800 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase shadow-2xs">
                          {{ item.tipo }}
                        </span>
                        @if (item.origenBancoSegundaInstancia === 'FINAL_HEREDADO') {
                          <span class="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.2 text-[9px] font-black uppercase text-indigo-700" title="Usa el banco del Examen Final">
                            B. Final
                          </span>
                        } @else if (item.origenBancoSegundaInstancia === 'NUEVO') {
                          <span class="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.2 text-[9px] font-black uppercase text-amber-800" title="Usa un banco nuevo cargado para 2da Instancia">
                            B. Nuevo
                          </span>
                        }
                      </div>
                    </td>

                    <!-- Fecha / Hora -->
                    <td class="p-3.5">
                      <div class="flex items-center gap-1 font-bold text-foreground">
                        <i class="pi pi-calendar text-primary text-[10px]"></i>
                        <span>{{ item.fechaDisplay || item.fecha }}</span>
                      </div>
                      <div class="text-[10px] text-muted-foreground font-mono">
                        {{ item.horario }} · {{ item.aula }}
                      </div>
                      @if ((item.cantidadReprogramadosAgendados || 0) > 0 && item.proximaFechaReprogramada) {
                        <div class="mt-1 inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                          <i class="pi pi-calendar-clock text-[9px] text-sky-700"></i>
                          <span>Reprog: {{ item.proximaFechaReprogramada }} · {{ item.proximoHorarioReprogramado }}</span>
                        </div>
                      }
                    </td>

                    <!-- Modalidad -->
                    <td class="p-3.5 text-center">
                      @if (item.modalidad === 'VIRTUAL') {
                        <span class="bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-black px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                          <i class="pi pi-desktop text-[9px]"></i> Virtual
                        </span>
                      } @else if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA' || (!item.modalidad && !item.conCartilla)) {
                        <span class="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                          <i class="pi pi-file text-[9px]"></i> Sin Cartilla
                        </span>
                      } @else {
                        <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                          <i class="pi pi-file-check text-[9px]"></i> Con Cartilla
                        </span>
                      }
                    </td>

                    <!-- Flujo de Estados -->
                    <td class="p-3.5 text-center">
                      <div class="inline-flex items-center gap-1 bg-muted/50 p-1.5 rounded-xl border border-border shadow-2xs">
                        @for (st of getPasosFlujo(item); track st.key) {
                          <div class="relative group/tooltip">
                            <button 
                              [class]="getPasoBotonClass(item, st.key)"
                              [disabled]="esConsultaAcademica() || pasoBloqueadoPorCartillas(item, st.key) || validacionPorBancoBloqueada(item, st.key) || politicaTemporalBloqueada(item, st.key)"
                              (click)="clickPasoEstado(item, st.key)"
                              class="h-7 w-7 rounded-lg transition-all flex items-center justify-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-60">
                              <i [class]="getPasoIcon(item, st)" class="text-xs"></i>
                            </button>

                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/tooltip:flex flex-col items-center z-50 pointer-events-none animate-fade-in">
                              <div class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2.5 rounded-lg shadow-xl whitespace-nowrap text-center">
                                <div class="font-extrabold text-amber-300">{{ st.label }}</div>
                                <div class="text-[9px] text-slate-300">{{ getPasoTooltip(item, st) }}</div>
                              </div>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }
                      </div>
                      @if (ultimaActividad(item); as actividad) {
                        <div class="mt-1 text-[9px] text-muted-foreground whitespace-nowrap">
                          <i class="pi pi-clock mr-1"></i>{{ formatearFechaHoraAuditoria(actividad.fechaEvento) }} · {{ actividad.usuario || 'Sistema' }}
                        </div>
                      }
                      @if (item.sincronizadoSea) {
                        <div class="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[9px] font-bold">
                          <i class="pi pi-cloud text-[9px] text-sky-600"></i> SEA Sincronizado
                        </div>
                      }
                    </td>

                    <td class="p-3.5 text-center">
                      <div class="relative inline-flex group/cartillas">
                        @if (item.modalidad !== 'VIRTUAL') {
                          <button
                            (click)="abrirGestionCartillas(item)"
                            [disabled]="!puedeGestionarCartillas(item)"
                          [attr.aria-label]="item.modalidad === 'PRESENCIAL_SIN_CARTILLA' ? 'Gestionar lista de firmas' : 'Gestionar marcas OMR y lista de estudiantes'"
                          [class]="marcaImpresa(item) ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-teal-700 bg-teal-50 border-teal-200'"
                          class="relative h-8 w-8 p-0 rounded-lg hover:bg-teal-100 border flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-35">
                          <i class="pi pi-id-card text-xs"></i>
                          @if (marcaImpresa(item)) {
                            <span class="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-emerald-600 text-white border border-white flex items-center justify-center">
                              <i class="pi pi-check text-[8px]"></i>
                            </span>
                          }
                        </button>
                        <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/cartillas:flex flex-col items-center z-50 pointer-events-none">
                          <div class="bg-slate-900 text-white text-[10px] font-bold py-2 px-2.5 rounded-lg shadow-xl whitespace-nowrap">
                            <div class="font-extrabold text-white mb-1">Estado de impresión</div>
                            @if (item.modalidad === 'PRESENCIAL_CARTILLA') { <div class="flex items-center justify-between gap-3"><span class="text-slate-300">Marcas OMR</span><span [class.text-emerald-300]="textoEstadoMarcas(item) === 'Impresa'" [class.text-amber-300]="textoEstadoMarcas(item) !== 'Impresa'">{{ textoEstadoMarcas(item) }}</span></div> } @else { <div class="flex items-center justify-between gap-3"><span class="text-slate-300">Marcas OMR</span><span class="text-slate-400">No aplica</span></div> }
                            <div class="flex items-center justify-between gap-3"><span class="text-slate-300">Lista de estudiantes</span><span [class.text-emerald-300]="textoEstadoLista(item) === 'Impresa'" [class.text-amber-300]="textoEstadoLista(item) !== 'Impresa'">{{ textoEstadoLista(item) }}</span></div>
                          </div>
                          <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                        </div>
                        } @else {
                          <span class="text-muted-foreground/50">—</span>
                        }
                      </div>
                    </td>

                    <!-- Documento oficial -->
                    <td class="p-3.5 text-center">
                      <div class="inline-flex items-center gap-1.5">
                        @if (puedeMostrarDocumento(item)) {
                        <div class="relative inline-flex group/documento">
                          @if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA') {
                            <button
                              (click)="abrirPdfExamen(item)"
                              title="Descargar examen oficial sin cartilla"
                              aria-label="Descargar examen oficial sin cartilla"
                              class="h-7 w-7 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 flex items-center justify-center transition-colors cursor-pointer">
                              <i class="pi pi-file-word text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/documento:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Examen oficial (.doc/.docx)
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          } @else {
                            <button
                              (click)="abrirPdfExamen(item)"
                              title="Abrir examen PDF"
                              aria-label="Abrir examen PDF"
                              class="h-7 w-7 rounded-lg text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 flex items-center justify-center transition-colors cursor-pointer">
                              <i class="pi pi-file-pdf text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/documento:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Examen PDF oficial
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          }
                        </div>
                        }
                        @if (puedeMostrarPatronCalificado(item)) {
                          <div class="relative inline-flex group/patronDocumento">
                            <button
                              (click)="imprimirPatronCalificadoDirecto(item)"
                              title="Imprimir patrones de variantes para firma y sello"
                              aria-label="Imprimir patrones de variantes para firma y sello"
                              class="h-7 w-7 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 flex items-center justify-center transition-colors cursor-pointer">
                              <i class="pi pi-print text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/patronDocumento:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">Patrones · firma y sello</span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                          <div class="relative inline-flex group/auditoriaPatron">
                            <button
                              (click)="abrirPatronCalificado(item)"
                              title="Previsualizar auditoría de variantes"
                              aria-label="Previsualizar auditoría de variantes"
                              class="h-7 w-7 rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 flex items-center justify-center transition-colors cursor-pointer">
                              <i class="pi pi-eye text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/auditoriaPatron:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">Auditoría · previsualizar origen</span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }
                        @if (puedeImprimirListaEntrega(item)) {
                          <!-- Planilla Oficial de Entrega y Control de Habilitación en DOCUMENTOS -->
                          <div class="relative inline-flex group/listaEntregaDoc">
                            <button
                              (click)="abrirListaEntregaDocente(item)"
                              title="Planilla Oficial de Entrega y Control de Habilitación (Oficio)"
                              aria-label="Planilla Oficial de Entrega y Control de Habilitación (Oficio)"
                              class="h-7 w-7 rounded-lg text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 flex items-center justify-center transition-colors cursor-pointer">
                              <i class="pi pi-list-check text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/listaEntregaDoc:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Planilla Control de Habilitados (Oficio)
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }
                        @if (tieneConciliacionConRegularizados(item)) {
                          <!-- Acta de Regularizaciones en Devolución (Con Marcas) -->
                          <div class="relative inline-flex group/actaConciliacion">
                            <button
                              (click)="abrirActaConciliacionIndividual(item)"
                              title="Acta Oficial de Regularizaciones en Devolución (Con Marcas de quienes rindieron)"
                              aria-label="Acta Oficial de Regularizaciones en Devolución"
                              class="h-7 w-7 rounded-lg text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 flex items-center justify-center transition-colors cursor-pointer shadow-xs">
                              <i class="pi pi-file-check text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/actaConciliacion:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Acta de Regularizaciones (Con Marcas)
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }
                        @if (!puedeMostrarDocumento(item) && !puedeMostrarPatronCalificado(item) && !puedeImprimirListaEntrega(item) && !tieneConciliacionConRegularizados(item)) {
                          <span class="text-muted-foreground/50">—</span>
                        }
                      </div>
                    </td>

                    <!-- Acciones -->
                    <td class="p-3.5 text-center">
                      <div class="inline-flex items-center gap-1.5">
                        
                        <!-- 1. Bitácora -->
                        <div class="relative group/bitacora">
                          <button 
                            (click)="abrirBitacora(item)"
                            class="h-7 w-7 rounded-lg bg-muted hover:bg-border text-foreground border border-border flex items-center justify-center cursor-pointer transition-colors">
                               <i class="pi pi-clock text-xs"></i>
                          </button>
                          <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/bitacora:flex flex-col items-center z-50 pointer-events-none">
                            <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                              Bitácora de Trazabilidad
                            </span>
                            <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                          </div>
                        </div>

                        <!-- Conciliación de Pagos en Devolución -->
                        @if (item.etapa === 'Entregado' || item.etapa === 'Devuelto') {
                          <div class="relative group/conciliacionBtn">
                            <button
                              (click)="abrirModalConciliacionManual(item)"
                              title="Verificar y conciliar regularizaciones de pago"
                              aria-label="Verificar y conciliar regularizaciones de pago"
                              class="h-7 w-7 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center cursor-pointer transition-colors">
                              <i class="pi pi-file-edit text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/conciliacionBtn:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Conciliación de Pagos en Caja
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        <!-- 2. Variantes, patrones y asignaciones persistidas -->
                        @if (puedeMostrarConfiguracion(item)) {
                          <div class="relative group/configuracion">
                            <button
                              (click)="abrirConfiguracionGeneracion(item)"
                              title="Ver variantes, patrones y asignaciones"
                              aria-label="Ver variantes, patrones y asignaciones"
                              class="h-7 w-7 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center justify-center cursor-pointer transition-colors">
                              <i class="pi pi-sitemap text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/configuracion:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">Variantes y patrones guardados</span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        <!-- 3. Notas OMR persistidas -->
                        @if (puedeMostrarNotas(item)) {
                          <div class="relative group/notas">
                            <button
                              (click)="abrirNotasOmr(item)"
                              title="Ver notas y escaneados OMR"
                              aria-label="Ver notas y escaneados OMR"
                              class="h-7 w-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center cursor-pointer transition-colors">
                              <i class="pi pi-chart-bar text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/notas:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">Notas y escaneados OMR</span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }


                        @if (puedeMostrarNotasDocente(item)) {
                          <div class="relative group/notasDocente">
                            <button
                              (click)="abrirNotasDocente(item)"
                              title="Cargar notas del docente"
                              aria-label="Cargar notas del docente"
                              class="h-7 w-7 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center cursor-pointer transition-colors">
                              <i class="pi pi-pencil text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/notasDocente:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">{{ puedeEditarNotasDocente(item) ? 'Cargar notas del docente' : 'Ver notas registradas' }}</span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        @if (puedeMostrarResultadosVirtuales(item)) {
                          <div class="relative group/resultadosVirtuales">
                            <button
                              (click)="abrirResultadosVirtuales(item)"
                              title="Ver respuestas y resultados virtuales"
                              aria-label="Ver respuestas y resultados virtuales"
                              class="h-7 w-7 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-200 flex items-center justify-center cursor-pointer transition-colors">
                              <i class="pi pi-chart-bar text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/resultadosVirtuales:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">Resultados y respuestas virtuales</span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        @if (puedeAbrirAgendaReprogramacion(item)) {
                          <div class="relative group/agendaReprog">
                            <button
                              (click)="abrirModalAgendarReprogramacion(item)"
                              title="Agenda de exámenes reprogramados (Director / Evaluaciones)"
                              aria-label="Agenda de exámenes reprogramados"
                              [class]="(item.cantidadReprogramadosAgendados || 0) > 0 ? 'bg-sky-100 hover:bg-sky-200 text-sky-800 border-sky-300' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'"
                              class="h-7 w-7 rounded-lg border flex items-center justify-center cursor-pointer transition-colors shadow-2xs">
                              <i class="pi pi-calendar-clock text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/agendaReprog:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                {{ (item.cantidadReprogramadosAgendados || 0) > 0 ? 'Ver / Editar Agenda Reprogramados' : 'Agendar Reprogramado' }}
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        <!-- 4. Sincronizar Notas con SEA (Push POST) -->
                        @if (puedeSincronizarNotasSea(item)) {
                          <div class="relative group/sincronizarSea">
                            <button
                              (click)="abrirModalSincronizarSea(item)"
                              title="Sincronizar notas teóricas con el SEA"
                              aria-label="Sincronizar notas teóricas con el SEA"
                              [class]="item.sincronizadoSea ? 'bg-sky-100 hover:bg-sky-200 text-sky-800 border-sky-300' : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'"
                              class="h-7 w-7 rounded-lg border flex items-center justify-center cursor-pointer transition-colors shadow-2xs">
                              <i class="pi pi-cloud-upload text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/sincronizarSea:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                {{ item.sincronizadoSea ? 'Re-sincronizar notas con SEA (Actas)' : 'Sincronizar notas con SEA (Actas)' }}
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        <!-- 5. Botón Restablecer a Validado -->
                        @if (puedeRestablecer(item)) {
                          <div class="relative group/reestablecer">
                            <button 
                              (click)="solicitarReestablecimiento(item)"
                              class="h-7 w-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center cursor-pointer transition-colors shadow-2xs">
                              <i class="pi pi-refresh text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/reestablecer:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-rose-950 text-rose-100 text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Restablecer a Validado (Obliga Motivo)
                              </span>
                              <div class="w-2 h-2 bg-rose-950 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        <!-- 5B. Botón Restaurar a Estado Previo (cuando fue restablecido) -->
                        @if (puedeRestaurar(item)) {
                          <div class="relative group/restaurar">
                            <button 
                              (click)="solicitarRestauracion(item)"
                              class="h-7 w-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
                              aria-label="Restaurar examen a su estado previo">
                              <i class="pi pi-undo text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/restaurar:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-emerald-950 text-emerald-100 text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Restaurar a {{ item.estadoPrevioRestablecimiento || 'Entregado' }}
                              </span>
                              <div class="w-2 h-2 bg-emerald-950 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                        <!-- 6. Historial de Generaciones (Solo ADMINISTRADOR_SISTEMA) -->
                        @if (esAdministradorSistema()) {
                          @if (item.modalidad !== 'PRESENCIAL_SIN_CARTILLA' && ['Programado', 'Validado'].includes(item.etapa) && bancoPreguntasCargado(item)) {
                            <div class="relative group/diagBanco">
                              <button
                                (click)="abrirDiagnosticoBancoIndividual(item)"
                                title="Diagnosticar y reparar cifrado de este examen"
                                aria-label="Diagnosticar y reparar cifrado de este examen"
                                class="h-7 w-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 flex items-center justify-center cursor-pointer transition-colors shadow-2xs">
                                <i class="pi pi-wrench text-xs"></i>
                              </button>
                              <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/diagBanco:flex flex-col items-center z-50 pointer-events-none">
                                <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                  Diagnosticar / Reparar Cifrado
                                </span>
                                <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                              </div>
                            </div>
                          }
                          <div class="relative group/historialGen">
                            <button
                              (click)="abrirModalHistorialGeneraciones(item)"
                              title="Historial y restauración de versiones generadas"
                              aria-label="Historial y restauración de versiones generadas"
                              class="h-7 w-7 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 flex items-center justify-center cursor-pointer transition-colors shadow-2xs">
                              <i class="pi pi-history text-xs"></i>
                            </button>
                            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/historialGen:flex flex-col items-center z-50 pointer-events-none">
                              <span class="bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg shadow-lg whitespace-nowrap">
                                Historial de Generaciones (Restaurar)
                              </span>
                              <div class="w-2 h-2 bg-slate-900 rotate-45 -mt-1"></div>
                            </div>
                          </div>
                        }

                      </div>
                    </td>

                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Barra Inferior de Resumen -->
          <div class="p-3.5 border-t border-border bg-muted/20 flex items-center justify-between text-xs text-muted-foreground font-bold">
            <span>Total evaluaciones filtradas: {{ evaluacionesFiltradas().length }}</span>
            <span class="font-mono text-primary">Sincronizado con el servicio institucional · Gestión 2-2026</span>
          </div>
        }
      </div>

      <!-- MODAL 1: MODAL DE VALIDACIÓN Y ENCRIPTACIÓN DOCENTE -->
      @if (evaluacionSeleccionadaParaValidar()) {
        <div class="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center font-black">
                  <i class="pi pi-shield text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Validación de Banco por Docente</h3>
                  <p class="text-xs text-muted-foreground">
                    [{{ evaluacionSeleccionadaParaValidar()?.codigo }}] {{ evaluacionSeleccionadaParaValidar()?.materia }}
                  </p>
                </div>
              </div>

              <button (click)="cerrarModalValidar()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="space-y-3 text-xs">
              <div class="p-3 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl space-y-1.5 text-purple-950 dark:text-purple-200">
                <div class="font-bold flex items-center gap-1.5">
                  <i class="pi pi-info-circle text-purple-600"></i>
                  <span>Aprobación y Cifrado de Banco</span>
                </div>
                <p class="text-[11px] leading-relaxed">
                  El estado <strong>Validado</strong> se activa oficialmente cuando el docente aprueba y encripta el banco desde el menú <strong>Banco de Preguntas</strong>. También puedes confirmar la validación del banco Excel oficial directamente:
                </p>
              </div>

              <div class="p-3 bg-muted/40 border border-border rounded-xl space-y-1.5 font-mono text-[10px]">
                <div class="flex justify-between">
                  <span class="text-muted-foreground">Archivo Banco:</span>
                  <span class="font-bold text-foreground">BANCO_{{ evaluacionSeleccionadaParaValidar()?.codigo }}_FINAL.xlsx</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-muted-foreground">Total Preguntas:</span>
                  <span class="font-bold text-emerald-600">30 Preguntas Verificadas con 5 Opciones (OK)</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-muted-foreground">Cifrado de Seguridad:</span>
                  <span class="font-bold text-purple-700">AES-256 / SHA-256</span>
                </div>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2 border-t border-border">
              <button (click)="cerrarModalValidar()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">
                Cancelar
              </button>

              <button 
                (click)="confirmarValidacionDocente()" 
                class="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black shadow-xs cursor-pointer flex items-center gap-1.5">
                <i class="pi pi-shield"></i>
                <span>Confirmar y Pasar a 'Validado'</span>
              </button>
            </div>

          </div>
        </div>
      }

      <!-- MODAL 2: PREPARACIÓN O GENERACIÓN -->
      @if (evaluacionSeleccionadaParaParametrizar()) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden animate-scale-in my-4 space-y-4 p-6">
            
            <!-- Cabecera -->
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-black text-lg border border-purple-200">
                  <i class="pi pi-sliders-h"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">{{ evaluacionSeleccionadaParaParametrizar()?.modalidad === 'VIRTUAL' ? 'Preparación del examen virtual' : 'Parámetros y generación del examen PDF' }}</h3>
                  <p class="text-xs text-muted-foreground">
                    [{{ evaluacionSeleccionadaParaParametrizar()?.codigo }}] {{ evaluacionSeleccionadaParaParametrizar()?.materia }} · Grupo {{ evaluacionSeleccionadaParaParametrizar()?.grupo }}
                  </p>
                </div>
              </div>

              <button (click)="cerrarModalParametrizacion()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="space-y-4 text-xs">

              @if (esSegundaInstanciaParametrizacion() && evaluacionSeleccionadaParaParametrizar()?.origenBancoSegundaInstancia === 'FINAL_HEREDADO') {
                <div class="rounded-xl border-2 border-amber-300 bg-amber-50 p-3.5 flex items-start gap-3 text-amber-950 shadow-2xs">
                  <i class="pi pi-info-circle text-amber-700 text-base mt-0.5 shrink-0"></i>
                  <div class="space-y-0.5">
                    <div class="text-xs font-black uppercase tracking-wide text-amber-900">
                      Se usará el banco del Examen Final
                    </div>
                    <p class="text-[11px] leading-snug text-amber-900/90">
                      El docente no cargó un banco nuevo para esta 2da Instancia. El sistema utilizará automáticamente el banco del <strong>Examen Final</strong>.
                    </p>
                  </div>
                </div>
              }
              
              @if (evaluacionSeleccionadaParaParametrizar()?.modalidad !== 'VIRTUAL') {
              <!-- 1. PARÁMETROS OFICIALES DE DIAGRAMACIÓN -->
              <div class="bg-muted/40 border border-border rounded-xl p-4 space-y-3">
                <div class="flex items-center justify-between text-foreground font-black text-xs border-b border-border pb-2">
                  <div class="flex items-center gap-2">
                    <i class="pi text-primary" [class.pi-desktop]="evaluacionSeleccionadaParaParametrizar()?.modalidad === 'VIRTUAL'" [class.pi-palette]="evaluacionSeleccionadaParaParametrizar()?.modalidad !== 'VIRTUAL'"></i>
                    <span>{{ evaluacionSeleccionadaParaParametrizar()?.modalidad === 'VIRTUAL' ? 'Parámetros del examen virtual' : 'Parámetros de Diagramación' }}</span>
                  </div>
                  <span class="text-[10px] font-mono text-purple-700 dark:text-purple-300 font-bold bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-full border border-purple-200">
                    {{ configuracionParcialActual().totalPreguntas }} Preguntas ({{ configuracionParcialActual().facil }} Fáciles, {{ configuracionParcialActual().medio }} Medias, {{ configuracionParcialActual().dificil }} Difíciles)
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  
                  <!-- Formato de Hoja -->
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                      Formato Hoja
                    </label>
                    <div class="w-full bg-card border border-border rounded-lg p-2 font-bold text-xs">Oficio (Folio UNITEPC)</div>
                  </div>

                  <!-- Tipo de Letra (Font Family) -->
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                      Tipo de Letra (Fuente)
                    </label>
                    <div class="w-full bg-card border border-border rounded-lg p-2 font-bold text-xs">Times New Roman</div>
                  </div>

                  <!-- Tamaño de Fuente -->
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                      Tamaño de Letra
                    </label>
                    <div class="w-full bg-card border border-border rounded-lg p-2 font-bold text-xs">11.0 pt (Grande)</div>
                  </div>

                  <!-- Espaciado / Interlineado -->
                  <div>
                    <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">
                      Espaciado (Leading)
                    </label>
                    <div class="w-full bg-card border border-border rounded-lg p-2 font-bold text-xs">1.0em (línea) · 1.5em (pregunta)</div>
                  </div>

                </div>
              </div>
              } @else {
                <!-- Configuración exclusiva del examen virtual -->
                <div class="bg-purple-50 border border-purple-200 rounded-xl p-4 space-y-3">
                  <div class="flex items-center justify-between text-purple-950 font-black text-xs border-b border-purple-200 pb-2">
                    <div class="flex items-center gap-2">
                      <i class="pi pi-desktop text-purple-700"></i>
                      <span>Configuración del examen virtual</span>
                    </div>
                    <span class="text-[10px] font-mono text-purple-800 font-bold bg-white/70 px-2 py-0.5 rounded-full border border-purple-200">
                      Sin PDF ni cartilla
                    </span>
                  </div>

                  <p class="text-[11px] text-purple-950 leading-relaxed">
                    Se conservarán la secuencia, el contenido y el ratio del examen con cartilla. Cada estudiante resolverá su variante dentro de la sala virtual y sus respuestas se guardarán automáticamente.
                  </p>

                  <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div class="bg-white/70 border border-purple-200 rounded-lg p-2">
                      <span class="block text-[10px] uppercase tracking-wider text-purple-700 font-extrabold">Variantes a preparar</span>
                      <strong class="text-sm text-purple-950">{{ variantesCalculadas() }}</strong>
                    </div>
                    <div class="bg-white/70 border border-purple-200 rounded-lg p-2 flex flex-col justify-between">
                      <span class="block text-[10px] uppercase tracking-wider text-purple-700 font-extrabold">Ratio alumnos / var.</span>
                      <div class="flex items-center gap-1.5 mt-1">
                        <button type="button" (click)="cambiarRatioPorVariante(-1)" class="w-6 h-6 rounded bg-purple-100 hover:bg-purple-200 text-purple-900 font-black text-xs flex items-center justify-center cursor-pointer transition">−</button>
                        <input
                          type="number"
                          min="1"
                          max="30"
                          class="w-12 rounded border border-purple-300 bg-white px-1 py-0.5 text-center font-mono text-xs font-black text-purple-900 outline-none focus:ring-2 focus:ring-purple-300"
                          [value]="ratioEstudiantesPorVariante()"
                          (input)="onRatioEstudiantesPorVarianteChange($event)"
                          aria-label="Cantidad de estudiantes por variante"
                        />
                        <button type="button" (click)="cambiarRatioPorVariante(1)" class="w-6 h-6 rounded bg-purple-100 hover:bg-purple-200 text-purple-900 font-black text-xs flex items-center justify-center cursor-pointer transition">+</button>
                      </div>
                    </div>
                    <div class="bg-white/70 border border-purple-200 rounded-lg p-2">
                      <span class="block text-[10px] uppercase tracking-wider text-purple-700 font-extrabold">Acceso</span>
                      <strong class="text-sm text-purple-950">Sala + token individual</strong>
                    </div>
                    <div class="bg-white/70 border border-purple-200 rounded-lg p-2">
                      <span class="block text-[10px] uppercase tracking-wider text-purple-700 font-extrabold">Duración</span>
                      <strong class="text-sm text-purple-950">{{ duracionExamenVirtualMinutos() }} minutos</strong>
                    </div>
                  </div>
                </div>
              }

              <!-- 2. NÓMINA DE ESTUDIANTES INSCRITOS -->
              <div class="p-4 bg-card border border-border rounded-xl space-y-3 shadow-2xs">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                  <div class="flex items-center gap-2 text-foreground font-black text-xs">
                    <i class="pi pi-users text-primary"></i>
                    <span>
                      @if (esSegundaInstanciaParametrizacion()) {
                        Estudiantes para 2da Instancia ({{ codigosSeleccionadosSegundaInstancia().size }} seleccionados de {{ estudiantesInscritos().length }})
                      } @else {
                        Nómina de Estudiantes Inscritos ({{ estudiantesInscritos().length }} Alumnos)
                      }
                    </span>
                  </div>
                  @if (esSegundaInstanciaParametrizacion()) {
                    <div class="flex flex-wrap items-center gap-1.5">
                      <button type="button" (click)="soloHabilitadosSegundaInstancia.set(!soloHabilitadosSegundaInstancia())"
                        class="px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors"
                        [class]="soloHabilitadosSegundaInstancia()
                          ? 'bg-purple-600 text-white border-purple-700'
                          : 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200'">
                        {{ soloHabilitadosSegundaInstancia() ? 'Mostrando habilitados (' + estudiantesHabilitadosSegundaInstanciaCount() + ')' : 'Solo habilitados 2da (' + estudiantesHabilitadosSegundaInstanciaCount() + ')' }}
                      </button>
                      <button type="button" (click)="seleccionarTodosPendientesSegundaInstancia()" class="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold cursor-pointer">
                        Seleccionar pendientes
                      </button>
                      <button type="button" (click)="limpiarSeleccionSegundaInstancia()" class="px-2 py-1 rounded-lg bg-muted hover:bg-muted/80 text-muted-foreground border border-border text-[10px] font-bold cursor-pointer">
                        Limpiar
                      </button>
                      @if (esEntornoLocal && (esAdministradorSistema() || esResponsableEvaluaciones())) {
                        <button type="button" (click)="simularPagoSegundaInstanciaLocal()" [disabled]="simulandoPagoSegundaInstancia()" class="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold cursor-pointer disabled:opacity-50">
                          {{ simulandoPagoSegundaInstancia() ? 'Simulando...' : '+ Simular habilitado 2da (Local)' }}
                        </button>
                      }
                    </div>
                  }
                  <label class="flex items-center gap-1.5 text-[10px] font-bold text-purple-900">
                    <span>Ratio por variante</span>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      class="w-12 rounded border border-purple-300 bg-white px-1.5 py-1 text-center font-mono text-[10px] font-black text-purple-900 outline-none focus:ring-2 focus:ring-purple-300"
                      [value]="ratioEstudiantesPorVariante()"
                      (input)="onRatioEstudiantesPorVarianteChange($event)"
                      aria-label="Cantidad de estudiantes por variante"
                    />
                    <span>alumnos</span>
                  </label>
                  <span class="text-[10px] text-purple-700">Predeterminado por Administración; editable para este examen.</span>
                </div>

                <!-- Lista de Estudiantes (Solo Código + Nombres + Apellidos) -->
                <div class="bg-muted/30 border border-border rounded-xl p-3 max-h-40 overflow-y-auto space-y-1 text-[11px]">
                  @if (cargandoEstudiantesInscritos()) {
                    <div class="py-4 text-center font-bold text-muted-foreground"><i class="pi pi-spin pi-spinner mr-1"></i> Consultando la nómina oficial...</div>
                  } @else if (!estudiantesInscritos().length) {
                    <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center font-bold text-amber-900">
                      No se encontraron estudiantes inscritos para este grupo. Verifique la asignatura, el grupo y el docente antes de preparar el examen.
                    </div>
                  } @else {
                    @if (esSegundaInstanciaParametrizacion() && soloHabilitadosSegundaInstancia() && estudiantesVisiblesParametrizacion().length === 0) {
                      <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center font-bold text-amber-900">
                        Ningún estudiante figura como habilitado para 2da Instancia en este grupo todavía.
                      </div>
                    }
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      @for (est of estudiantesVisiblesParametrizacion(); track est.codigo; let idx = $index) {
                        @if (esSegundaInstanciaParametrizacion()) {
                          <label class="flex items-center gap-1.5 p-1.5 bg-card rounded-lg border border-border/80 truncate"
                            [class.cursor-pointer]="est.secondInstance"
                            [class.hover:border-indigo-300]="est.secondInstance"
                            [class.opacity-75]="!est.secondInstance"
                            [class.border-indigo-400]="est.secondInstance && codigosSeleccionadosSegundaInstancia().has(est.codigo)"
                            [class.bg-indigo-50]="est.secondInstance && codigosSeleccionadosSegundaInstancia().has(est.codigo)">
                            @if (est.secondInstance) {
                              <input
                                type="checkbox"
                                [checked]="codigosSeleccionadosSegundaInstancia().has(est.codigo)"
                                (change)="toggleEstudianteSegundaInstancia(est.codigo)"
                                class="w-3.5 h-3.5 text-indigo-600 rounded border-border cursor-pointer shrink-0">
                            }
                            <span class="font-mono font-bold text-primary text-[10px] shrink-0">[{{ est.codigo }}]</span>
                            <span class="font-bold text-foreground truncate uppercase flex-1">
                              {{ est.nombres }} {{ est.apellido1 }} {{ est.apellido2 }}
                            </span>
                            @if (est.secondInstance) {
                              <span class="rounded bg-purple-100 text-purple-800 px-1.5 py-0.5 text-[9px] font-black shrink-0">Habilitado 2da</span>
                            } @else {
                              <span class="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[9px] font-bold shrink-0">No habilitado</span>
                            }
                            @if (codigosYaGeneradosSegundaInstancia().has(est.codigo)) {
                              <span class="rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[9px] font-black shrink-0">Ya generado</span>
                            }
                          </label>
                        } @else {
                          <div class="flex items-center gap-2 p-1.5 bg-card rounded-lg border border-border/80 truncate">
                            <span class="font-mono font-bold text-primary text-[10px] shrink-0">[{{ est.codigo }}]</span>
                            <span class="font-bold text-foreground truncate uppercase">
                              {{ est.nombres }} {{ est.apellido1 }} {{ est.apellido2 }}
                            </span>
                          </div>
                        }
                      }
                    </div>
                  }
                </div>

                @if (evaluacionSeleccionadaParaParametrizar()?.modalidad === 'VIRTUAL') {
                <div class="p-2.5 bg-purple-50 border border-purple-200 rounded-xl flex items-center justify-between text-[11px] text-purple-950">
                  <div class="flex items-center gap-2 font-bold">
                    <i class="pi pi-desktop text-purple-700"></i>
                    <span>Examen virtual · respuestas guardadas automáticamente</span>
                  </div>
                  <span class="text-[10px] font-mono text-purple-800 font-black">{{ variantesCalculadas() }} variantes · sin PDF</span>
                </div>
                } @else {
                <!-- Banner informativo: configuración vigente -->
                <div class="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between text-[11px] text-indigo-950">
                  <div class="flex items-center gap-2 font-bold">
                    <i class="pi pi-file-edit text-indigo-700"></i>
                    <span>{{ configuracionParcialActual().totalPreguntas }} preguntas · {{ configuracionParcialActual().facil }} fáciles, {{ configuracionParcialActual().medio }} medias y {{ configuracionParcialActual().dificil }} difíciles · hoja de respuestas externa</span>
                  </div>
                  <span class="text-[10px] font-mono text-indigo-800 font-black">{{ configuracionParcialActual().formatoHoja }} · {{ configuracionParcialActual().tipoLetra }} {{ configuracionParcialActual().tamanoLetraPt }} pt</span>
                </div>
                }
              </div>

            </div>

            <!-- Botones -->
            <div class="flex justify-end gap-2 pt-3 border-t border-border">
              <button 
                (click)="cerrarModalParametrizacion()" 
                class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">
                Cancelar
              </button>

              <button 
                (click)="ejecutarGeneracionVariantes()" 
                [disabled]="consultandoSalaVirtual() || generandoTypst() || cargandoEstudiantesInscritos()"
                class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 text-white text-xs font-black shadow-md flex items-center gap-2 cursor-pointer transition-transform hover:scale-102 disabled:opacity-50 disabled:cursor-wait">
                <i class="pi" [class.pi-spin]="consultandoSalaVirtual()" [class.pi-spinner]="consultandoSalaVirtual()" [class.pi-desktop]="!consultandoSalaVirtual() && evaluacionSeleccionadaParaParametrizar()?.modalidad === 'VIRTUAL'" [class.pi-bolt]="!consultandoSalaVirtual() && evaluacionSeleccionadaParaParametrizar()?.modalidad !== 'VIRTUAL'"></i>
                <span>{{ consultandoSalaVirtual() ? 'Consultando sala existente...' : (evaluacionSeleccionadaParaParametrizar()?.modalidad === 'VIRTUAL' ? 'Preparar sala virtual y accesos' : 'Generar examen PDF (variantes según la nómina)') }}</span>
              </button>
            </div>

          </div>
        </div>
      }

      <!-- MODAL DE TANDAS DE PDF GENERADAS (2da Instancia sumativa) -->
      @if (dialogDocumentosTandas()) {
        <div class="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div class="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 class="text-sm font-black text-foreground">Documentos PDF generados por tanda</h3>
                <p class="text-xs text-muted-foreground">
                  {{ itemDocumentosTandas()?.codigo }} · {{ itemDocumentosTandas()?.materia }} ({{ itemDocumentosTandas()?.grupo }})
                </p>
              </div>
              <button (click)="dialogDocumentosTandas.set(false)" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="space-y-2 max-h-72 overflow-y-auto">
              @for (doc of documentosTandas(); track doc.archivoPdfPath; let idx = $index) {
                <div class="flex items-start justify-between gap-3 p-3 rounded-xl border border-border bg-muted/20">
                  <div class="min-w-0 space-y-1">
                    <div class="text-xs font-black text-foreground">
                      Tanda #{{ idx + 1 }} · Variantes {{ doc.variante }}
                      @if (doc.estudiantes?.length) {
                        <span class="ml-1 text-[10px] font-bold text-purple-700">({{ doc.estudiantes?.length }} est.)</span>
                      }
                    </div>
                    @if (doc.estudiantes?.length) {
                      <div class="flex flex-wrap gap-1">
                        @for (est of doc.estudiantes; track est) {
                          <span class="px-1.5 py-0.5 rounded bg-card border border-border text-[10px] font-medium text-foreground">{{ est }}</span>
                        }
                      </div>
                    }
                    <div class="text-[10px] font-mono text-muted-foreground truncate">{{ doc.nombreArchivo }}</div>
                  </div>
                  <button
                    type="button"
                    (click)="descargarPdfTanda(doc)"
                    class="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
                    <i class="pi pi-file-pdf text-xs"></i>
                    <span>Abrir PDF</span>
                  </button>
                </div>
              }
            </div>
            <div class="flex justify-end pt-2 border-t border-border">
              <button (click)="dialogDocumentosTandas.set(false)" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: CONFIRMACIÓN DE IMPRESIÓN SIN CARTILLA -->
      @if (dialogImpresionSinCartilla()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-[70] animate-fade-in overflow-y-auto">
          <div class="bg-card border border-emerald-200 rounded-2xl max-w-lg w-full max-h-[92vh] shadow-2xl overflow-hidden flex flex-col animate-scale-in">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-start gap-3">
                <div class="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center"><i class="pi pi-print"></i></div>
                <div>
                  <p class="text-[10px] font-black uppercase tracking-widest text-emerald-700">Confirmación de impresión</p>
                  <h3 class="text-base font-black text-foreground">Examen sin cartilla</h3>
                  <p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaImpresionSinCartilla()?.codigo }} · {{ evaluacionSeleccionadaImpresionSinCartilla()?.materia }}</p>
                </div>
              </div>
              <button (click)="cancelarImpresionSinCartilla()" [disabled]="confirmandoImpresionSinCartilla()" aria-label="Cerrar" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40"><i class="pi pi-times"></i></button>
            </div>

            <div class="p-5 space-y-4 overflow-y-auto text-xs">
              <div class="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-950 leading-relaxed flex gap-2.5">
                <i class="pi pi-info-circle text-amber-700 text-base mt-0.5"></i>
                <span>Descarga el archivo oficial, realiza la impresión y luego confirma para pasar el examen al estado <strong>Impreso</strong>. Si cancelas, el estado permanecerá en <strong>Validado</strong>.</span>
              </div>

              @if (cargandoDocumentoSinCartilla()) {
                <div class="rounded-xl border border-dashed border-border bg-muted/30 py-10 text-center text-muted-foreground">
                  <i class="pi pi-spin pi-spinner text-emerald-600 text-xl"></i>
                  <p class="mt-2 font-bold">Consultando el archivo oficial...</p>
                </div>
              } @else if (documentoSinCartilla()) {
                <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <div class="flex items-start gap-3">
                    <div class="h-10 w-10 shrink-0 rounded-xl bg-white text-emerald-700 flex items-center justify-center border border-emerald-200"><i class="pi pi-file-word text-lg"></i></div>
                    <div class="min-w-0 flex-1">
                      <p class="font-black text-emerald-950 break-words">{{ documentoSinCartilla()!.nombreArchivo }}</p>
                      <p class="mt-1 text-[11px] text-emerald-800">Archivo oficial · {{ formatoTamanoArchivo(documentoSinCartilla()!.tamanoBytes) }}</p>
                    </div>
                  </div>
                  <button (click)="descargarDocumentoSinCartilla()" [disabled]="descargandoDocumentoSinCartilla()" class="mt-4 w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2.5 text-white text-xs font-black cursor-pointer disabled:opacity-50">
                    <i class="pi" [class.pi-spin]="descargandoDocumentoSinCartilla()" [class.pi-spinner]="descargandoDocumentoSinCartilla()" [class.pi-download]="!descargandoDocumentoSinCartilla()"></i>
                    {{ descargandoDocumentoSinCartilla() ? 'Descargando...' : 'Descargar archivo del examen' }}
                  </button>
                  @if (archivoSinCartillaDescargado()) {
                    <p class="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700"><i class="pi pi-check-circle"></i>Archivo descargado. Ya puede imprimirlo.</p>
                  }
                </div>
              } @else {
                <div class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800 flex items-start gap-2.5">
                  <i class="pi pi-exclamation-triangle text-base mt-0.5"></i>
                  <span>{{ errorDocumentoSinCartilla() || 'No se encontró el archivo oficial del examen.' }}</span>
                </div>
              }
            </div>

            <div class="p-4 border-t border-border bg-muted/30 flex flex-wrap justify-end gap-2 shrink-0">
              <button (click)="cancelarImpresionSinCartilla()" [disabled]="confirmandoImpresionSinCartilla()" class="px-4 py-2 rounded-xl border border-border bg-card text-xs font-bold text-muted-foreground cursor-pointer disabled:opacity-50">Cancelar</button>
              <button (click)="confirmarImpresionSinCartilla()" [disabled]="!documentoSinCartilla() || confirmandoImpresionSinCartilla()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                <i class="pi" [class.pi-spin]="confirmandoImpresionSinCartilla()" [class.pi-spinner]="confirmandoImpresionSinCartilla()" [class.pi-check]="!confirmandoImpresionSinCartilla()"></i>
                {{ confirmandoImpresionSinCartilla() ? 'Confirmando...' : 'Aceptar y pasar a Impreso' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 3: GENERACIÓN ASÍNCRONA -->
      @if (dialogQueueWorker()) {
        <div class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden animate-scale-in space-y-4">
            
            <div class="bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 text-white p-4 flex items-center justify-between border-b border-purple-900">
              <div class="flex items-center gap-2.5">
                <i class="pi pi-cog text-purple-400 text-lg" [class.pi-spin]="generandoTypst()"></i>
                <h3 class="text-sm font-black">{{ esGeneracionVirtualActual() ? 'Preparación de examen virtual' : 'Generación de examen' }} #{{ queueJobId }}</h3>
              </div>
              <span class="text-[10px] font-mono bg-purple-900/60 px-2 py-0.5 rounded text-purple-300 border border-purple-500/30">
                COLA DE GENERACIÓN · ALTA PRIORIDAD
              </span>
            </div>

            <div class="p-5 space-y-4 text-xs">
              <div class="space-y-1.5">
                <div class="flex justify-between font-bold text-[11px] text-foreground">
                  <span>{{ queuePasoActual() }}</span>
                  <span class="font-mono text-purple-700 dark:text-purple-400 font-black">{{ queueProgress() }}%</span>
                </div>
                <div class="w-full h-2.5 bg-muted rounded-full overflow-hidden">
                  <div class="h-full bg-gradient-to-r from-purple-600 to-indigo-600 transition-all duration-300 rounded-full" [style.width.%]="queueProgress()"></div>
                </div>
              </div>

              <div class="bg-slate-950 text-emerald-400 p-3 rounded-xl font-mono text-[10px] h-40 overflow-y-auto space-y-1 border border-slate-800 shadow-inner">
                @for (log of queueLogs(); track log) {
                  <div>{{ log }}</div>
                }
              </div>
            </div>

            <div class="bg-muted/40 border-t border-border p-4 flex items-center justify-between gap-3">
              @if (errorGeneracionTypst()) {
                <span class="text-[11px] font-bold text-rose-700">{{ errorGeneracionTypst() }}</span>
                <button (click)="cerrarColaGeneracion()" class="shrink-0 px-4 py-2 rounded-xl border border-border bg-card text-xs font-bold text-muted-foreground cursor-pointer">Cerrar</button>
              } @else {
                <span class="text-[11px] font-bold text-muted-foreground">{{ esGeneracionVirtualActual() ? 'Se crearán la sala y los accesos individuales; no se generará PDF.' : 'El PDF estará disponible en Documentos al completar la generación.' }}</span>
              }
            </div>

          </div>
        </div>
      }

      <!-- MODAL: SALA VIRTUAL Y TOKENS -->
      @if (dialogSalaVirtual()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-purple-200 rounded-2xl max-w-4xl w-full max-h-[90vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0">
              <div>
                <p class="text-[10px] font-black uppercase tracking-widest text-purple-700">{{ salaVirtualExistente() ? 'Sala virtual ya generada' : 'Sala virtual preparada' }}</p>
                <h3 class="text-lg font-black text-foreground">Gestión de Examen Virtual y Acceso</h3>
                <p class="text-xs text-muted-foreground">Comparte la información de acceso y el enlace institucional a los estudiantes para ingresar a la evaluación.</p>
              </div>
              <button (click)="cerrarSalaVirtual()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button>
            </div>
            <div class="p-5 space-y-4 overflow-y-auto">
              @if (salaVirtualCreada(); as sala) {
                <!-- Header con datos de la materia y examen -->
                @if (_obtenerEvaluacionSalaActual(); as evalItem) {
                  <div class="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div class="space-y-1">
                      <div class="flex items-center gap-2">
                        <span class="font-mono font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded text-[11px]">{{ evalItem.codigo }}</span>
                        <strong class="text-sm font-black text-slate-900">{{ evalItem.materia }}</strong>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">Grupo {{ evalItem.grupo }}</span>
                      </div>
                      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                        @if (evalItem.carreraNombre) { <span><i class="pi pi-book mr-1 text-[10px]"></i>{{ evalItem.carreraNombre }}</span> }
                        @if (evalItem.docenteNombre) { <span><i class="pi pi-user mr-1 text-[10px]"></i>{{ evalItem.docenteNombre }}</span> }
                        @if (evalItem.tipo) { <span><i class="pi pi-tag mr-1 text-[10px]"></i>{{ evalItem.tipo }}</span> }
                        @if (evalItem.fechaDisplay || evalItem.fecha) { <span><i class="pi pi-calendar mr-1 text-[10px]"></i>{{ evalItem.fechaDisplay || evalItem.fecha }}{{ evalItem.horario ? ' · ' + evalItem.horario : '' }}</span> }
                      </div>
                    </div>
                  </div>
                }

                <div class="grid gap-3 sm:grid-cols-3">
                  <div class="rounded-xl border border-purple-200 bg-purple-50 p-4"><span class="text-[10px] font-black uppercase text-purple-700">Código de sala</span><strong class="mt-1 block font-mono text-xl text-purple-950">{{ sala.codigoSala }}</strong></div>
                  <div class="rounded-xl border border-border bg-muted/40 p-4"><span class="text-[10px] font-black uppercase text-muted-foreground">Duración</span><strong class="mt-1 block text-xl text-foreground">{{ sala.duracionMinutos }} min</strong></div>
                  <div class="rounded-xl border border-border bg-muted/40 p-4"><span class="text-[10px] font-black uppercase text-muted-foreground">Estado</span><strong class="mt-1 block text-xl text-foreground">{{ sala.estado }}</strong></div>
                </div>

                <!-- ACCESO PARA TODO EL GRUPO (TOKEN / PIN) -->
                <div class="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-950">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p class="font-black text-sm text-indigo-950">Acceso grupal para estudiantes</p>
                      <p class="mt-1 max-w-2xl text-[11px] text-indigo-800 leading-relaxed">
                        Comparte la información de ingreso con los estudiantes por WhatsApp, Teams o en el aula. Al copiar, se incluye la materia, docente, código de sala, token y el link oficial.
                      </p>
                    </div>
                    @if (!tokenGrupoVirtual()) {
                      <button (click)="emitirTokenGrupoDesdeLista()" [disabled]="emitiendoTokenGrupoVirtual()" class="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-xs">
                        <i class="pi" [class.pi-spin]="emitiendoTokenGrupoVirtual()" [class.pi-spinner]="emitiendoTokenGrupoVirtual()" [class.pi-key]="!emitiendoTokenGrupoVirtual()"></i>
                        {{ emitiendoTokenGrupoVirtual() ? 'Emitiendo token...' : 'Emitir token grupal' }}
                      </button>
                    }
                  </div>

                  @if (tokenGrupoVirtual(); as token) {
                    <div class="mt-3.5 rounded-xl bg-white border border-indigo-200 p-4">
                      <div class="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <span class="text-[10px] font-black uppercase tracking-wider text-indigo-700">Token grupal / PIN de acceso</span>
                          <div class="mt-1 font-mono text-2xl font-black text-indigo-950 tracking-widest">{{ token }}</div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                          <button (click)="copiarTokenGrupoDesdeLista()" class="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-xs font-black transition cursor-pointer shadow-sm flex items-center gap-2" title="Copiar mensaje con materia, docente, link institucional y token para enviar a los estudiantes">
                            <i class="pi pi-copy text-sm"></i>
                            <span>Copiar datos para estudiantes</span>
                          </button>
                          <button (click)="copiarSoloToken()" class="rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 px-3 py-2.5 text-xs font-bold transition cursor-pointer flex items-center gap-1.5" title="Copiar únicamente el PIN de 6 dígitos">
                            <i class="pi pi-key text-xs"></i>
                            <span>Solo PIN</span>
                          </button>
                          <button (click)="emitirTokenGrupoDesdeLista()" [disabled]="emitiendoTokenGrupoVirtual()" class="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-3 py-2.5 text-xs font-bold transition cursor-pointer flex items-center gap-1" title="Generar un nuevo token para este grupo">
                            <i class="pi pi-refresh text-xs"></i>
                            <span>Renovar</span>
                          </button>
                        </div>
                      </div>

                      <div class="mt-3 pt-3 border-t border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-indigo-900">
                        <div class="flex items-center gap-1.5">
                          <i class="pi pi-link text-indigo-600"></i>
                          <span>Enlace para estudiantes: <a [href]="obtenerLinkExamenVirtual()" target="_blank" class="font-bold underline text-indigo-700 hover:text-indigo-900">{{ obtenerLinkExamenVirtual() }}</a></span>
                        </div>
                        <span class="text-muted-foreground text-[10px]">El estudiante ingresa a este enlace y completa la sala y el PIN.</span>
                      </div>
                    </div>
                  }
                </div>

                @if (sala.participantes.length) {
                  <div class="rounded-xl border border-border bg-muted/20 p-4">
                    <div class="flex items-center justify-between gap-3">
                      <p class="text-xs font-black text-foreground">Estudiantes conectados en la sala</p>
                      <span class="text-[10px] font-black text-muted-foreground">{{ sala.participantes.length }} registrados</span>
                    </div>
                    <div class="mt-3 overflow-x-auto">
                      <table class="w-full text-left text-xs">
                        <thead>
                          <tr class="border-b border-border text-[10px] font-black uppercase text-muted-foreground">
                            <th class="p-2">Código</th>
                            <th class="p-2">Estudiante</th>
                            <th class="p-2">Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (participante of sala.participantes; track participante.codigoEstudiante) {
                            <tr class="border-b border-border/70">
                              <td class="p-2 font-mono font-bold">{{ participante.codigoEstudiante }}</td>
                              <td class="p-2 font-bold">{{ participante.nombreEstudiante }}</td>
                              <td class="p-2">
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                                      [ngClass]="{
                                        'bg-emerald-100 text-emerald-800': participante.estado === 'EN_EXAMEN' || participante.estado === 'CONECTADO',
                                        'bg-amber-100 text-amber-800': participante.estado === 'ESPERANDO',
                                        'bg-blue-100 text-blue-800': participante.estado === 'FINALIZADO' || participante.estado === 'CALIFICADO',
                                        'bg-slate-100 text-slate-700': !['EN_EXAMEN','CONECTADO','ESPERANDO','FINALIZADO','CALIFICADO'].includes(participante.estado)
                                      }">
                                  {{ participante.estado }}
                                </span>
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  </div>
                }
              }
            </div>
            <div class="p-4 border-t border-border flex flex-wrap justify-end gap-2 shrink-0">
              @if (salaVirtualCreada()?.estado === 'PREPARADA') { 
                <button (click)="abrirSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-door-open mr-1"></i> Abrir sala para estudiantes</button> 
                <button (click)="iniciarSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-play mr-1"></i> Iniciar examen</button>
                <button (click)="abrirDialogoRestablecerSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-refresh mr-1"></i> Restablecer / Reconfigurar</button>
              }
              @else if (salaVirtualCreada()?.estado === 'ABIERTA') { 
                <button (click)="iniciarSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-play mr-1"></i> Iniciar examen</button> 
                <button (click)="abrirDialogoRestablecerSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-refresh mr-1"></i> Restablecer / Reconfigurar</button>
              }
              @else if (salaVirtualCreada()?.estado === 'EN_CURSO' || salaVirtualCreada()?.estado === 'PAUSADA') { 
                <span class="self-center text-[11px] font-bold text-emerald-700">Examen en curso.</span>
                <button (click)="cerrarSalaVirtualOperativa()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"><i class="pi pi-stop-circle"></i> Cerrar sala y calificar</button>
                <button (click)="abrirDialogoRestablecerSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-refresh mr-1"></i> Restablecer examen</button> 
              }
              @else if (salaVirtualCreada()?.estado === 'CERRADA' || salaVirtualCreada()?.estado === 'CALIFICADA') { <span class="self-center text-[11px] font-bold text-amber-700">El examen concluyó y puede restablecerse por una incidencia.</span><button (click)="abrirDialogoRestablecerSalaVirtual()" [disabled]="creandoSalaVirtual()" class="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-refresh mr-1"></i> Restablecer examen</button> }
              @else { <span class="self-center text-[11px] font-bold text-muted-foreground">La sala ya concluyó.</span> }
              <button (click)="cerrarSalaVirtual()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: MOTIVO DE RESTABLECIMIENTO DE SALA VIRTUAL -->
      @if (dialogRestablecerSalaVirtual()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-[60] animate-fade-in">
          <div class="bg-card border border-amber-200 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4">
              <div class="flex items-start gap-3">
                <div class="h-9 w-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center"><i class="pi pi-refresh"></i></div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Restablecer examen virtual</h3>
                  <p class="text-xs text-muted-foreground">{{ salaVirtualCreada()?.codigoSala }}</p>
                </div>
              </div>
              <button (click)="cerrarDialogoRestablecerSalaVirtual()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button>
            </div>
            <div class="p-5 space-y-4 text-xs">
              <label class="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">Acción a realizar</label>
              <div class="grid grid-cols-2 gap-2">
                <button type="button"
                        (click)="tipoRestablecimientoVirtual = 'ratio'"
                        [class]="tipoRestablecimientoVirtual === 'ratio' ? 'border-primary bg-primary/10 text-primary font-black shadow-2xs' : 'border-border bg-card text-muted-foreground font-semibold hover:border-muted-foreground/40'"
                        class="p-3 rounded-xl border text-left text-xs transition cursor-pointer flex flex-col gap-1">
                  <div class="flex items-center gap-1.5 font-black text-xs">
                    <i class="pi pi-sliders-h"></i>
                    <span>Redefinir Ratio</span>
                  </div>
                  <span class="text-[10px] opacity-80 leading-snug">Vuelve a Validado para cambiar el ratio y regenerar.</span>
                </button>

                <button type="button"
                        (click)="tipoRestablecimientoVirtual = 'incidencia'"
                        [class]="tipoRestablecimientoVirtual === 'incidencia' ? 'border-amber-400 bg-amber-500/10 text-amber-800 font-black shadow-2xs' : 'border-border bg-card text-muted-foreground font-semibold hover:border-muted-foreground/40'"
                        class="p-3 rounded-xl border text-left text-xs transition cursor-pointer flex flex-col gap-1">
                  <div class="flex items-center gap-1.5 font-black text-xs">
                    <i class="pi pi-refresh"></i>
                    <span>Reabrir por Incidencia</span>
                  </div>
                  <span class="text-[10px] opacity-80 leading-snug">Conserva respuestas y reabre la misma sala.</span>
                </button>
              </div>

              @if (tipoRestablecimientoVirtual === 'ratio') {
                <div class="rounded-xl border border-primary/20 bg-primary/5 p-3 text-primary leading-relaxed">
                  <i class="pi pi-info-circle mr-1 font-bold"></i>
                  La sala y variantes actuales serán eliminadas y la evaluación volverá al estado <b>Validado</b>. Se abrirá de inmediato el panel para <b>redefinir el ratio de estudiantes por variante</b> y volver a generar la sala virtual.
                </div>
              } @else {
                <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 leading-relaxed">
                  La sala volverá a estar disponible para los estudiantes. Se conservarán las respuestas guardadas y el restablecimiento quedará registrado en la bitácora.
                </div>
              }

              <label class="block space-y-1.5">
                <span class="font-black text-foreground">Motivo del restablecimiento *</span>
                <textarea [(ngModel)]="motivoRestablecimientoSalaVirtual" rows="2" placeholder="Ej.: redefinición de ratio por mayor cantidad de estudiantes" class="w-full rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-primary"></textarea>
              </label>
            </div>
            <div class="p-4 border-t border-border flex justify-end gap-2">
              <button (click)="cerrarDialogoRestablecerSalaVirtual()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cancelar</button>
              <button (click)="ejecutarRestablecimientoVirtual()" [disabled]="!motivoRestablecimientoSalaVirtual.trim() || creandoSalaVirtual()" class="px-5 py-2 rounded-xl text-white text-xs font-black cursor-pointer disabled:opacity-50 transition"
                      [ngClass]="tipoRestablecimientoVirtual === 'ratio' ? 'bg-primary hover:opacity-90' : 'bg-amber-600 hover:bg-amber-700'">
                <i class="pi" [class.pi-spin]="creandoSalaVirtual()" [class.pi-spinner]="creandoSalaVirtual()" [class.pi-refresh]="!creandoSalaVirtual()"></i> 
                {{ creandoSalaVirtual() ? 'Procesando...' : (tipoRestablecimientoVirtual === 'ratio' ? 'Restablecer y Redefinir Ratio' : 'Confirmar Reanudación') }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: SUPERVISIÓN DE COLA DE GENERACIÓN -->
      @if (dialogSupervisionCola()) {
        <div class="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden animate-scale-in">
            <div class="bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 text-white p-4 flex items-center justify-between">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center">
                  <i class="pi pi-list-check text-purple-300"></i>
                </div>
                <div>
                <h3 class="text-sm font-black">Supervisión de cola de generación</h3>
                  <p class="text-[10px] text-white/70">Tareas conocidas por el backend y mensajes pendientes en RabbitMQ</p>
                </div>
              </div>
              <button (click)="cerrarSupervisionCola()" aria-label="Cerrar supervisión de cola" title="Cerrar" class="h-8 w-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="p-5 space-y-4">
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2 text-xs font-bold text-foreground">
                  <i class="pi pi-inbox text-purple-700"></i>
                  <span>Mensajes pendientes en broker:</span>
                  @if (colaGeneracion()?.mensajesPendientes === -1) {
                    <span class="text-amber-600">No disponible</span>
                  } @else {
                    <span class="text-purple-700 font-black">{{ colaGeneracion()?.mensajesPendientes ?? 0 }}</span>
                  }
                </div>
                <button (click)="refrescarCola()" [disabled]="cargandoCola()" title="Actualizar cola" aria-label="Actualizar cola" class="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:text-purple-700 hover:bg-purple-50 flex items-center justify-center cursor-pointer disabled:opacity-50">
                  <i class="pi pi-refresh" [class.pi-spin]="cargandoCola()"></i>
                </button>
              </div>

              @if (errorCola()) {
                <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                  <i class="pi pi-exclamation-triangle"></i>
                  <span>{{ errorCola() }}</span>
                </div>
              } @else if (cargandoCola() && !colaGeneracion()) {
                <div class="py-10 text-center text-xs text-muted-foreground">
                  <i class="pi pi-spin pi-spinner text-purple-700 text-xl"></i>
                  <p class="mt-2 font-bold">Consultando tareas...</p>
                </div>
              } @else if ((colaGeneracion()?.tareas?.length ?? 0) === 0) {
                <div class="py-10 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                  <i class="pi pi-check-circle text-emerald-600 text-xl"></i>
                  <p class="mt-2 font-bold">No hay tareas registradas en la cola del backend.</p>
                </div>
              } @else {
                <div class="border border-border rounded-xl overflow-hidden">
                  <div class="grid grid-cols-[1.5fr_1fr_0.8fr_2fr] gap-3 bg-muted/60 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                    <span>Job</span><span>Rol de examen</span><span>Estado</span><span>Detalle</span>
                  </div>
                  <div class="max-h-72 overflow-y-auto divide-y divide-border">
                    @for (tarea of colaGeneracion()?.tareas ?? []; track tarea.jobId) {
                      <div class="grid grid-cols-[1.5fr_1fr_0.8fr_2fr] gap-3 px-3 py-2.5 items-center text-[11px]">
                        <span class="font-mono text-purple-700 truncate" [title]="tarea.jobId">{{ tarea.jobId }}</span>
                        <span class="font-mono text-foreground truncate" [title]="tarea.rolExamenId">{{ tarea.rolExamenId }}</span>
                        <span [class]="tarea.estado === 'ERROR' || tarea.estado === 'ERROR_PERSISTENCIA' ? 'bg-rose-50 text-rose-700 border-rose-200' : tarea.estado === 'COMPLETADO' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'" class="border rounded-full px-2 py-0.5 text-[9px] font-black uppercase text-center">
                          {{ tarea.estado }}
                        </span>
                        <span class="text-muted-foreground truncate" [title]="tarea.mensaje">{{ tarea.mensaje }}</span>
                      </div>
                    }
                  </div>
                </div>
              }
            </div>

            <div class="bg-muted/40 border-t border-border p-4 flex justify-end">
              <button (click)="cerrarSupervisionCola()" class="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: HISTORIAL DE VERSIONES GENERADAS (SOLO ADMINISTRADOR_SISTEMA) -->
      @if (dialogHistorialGeneraciones()) {
        <div class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden animate-scale-in my-auto max-h-[90vh] flex flex-col">
            <!-- Header -->
            <div class="bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 text-white p-4.5 flex items-center justify-between shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-300">
                  <i class="pi pi-history text-lg"></i>
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="text-sm font-black text-white">Historial de Generaciones Typst</h3>
                    <span class="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-400/30">Admin</span>
                  </div>
                  @if (evaluacionSeleccionadaHistorial(); as ev) {
                    <p class="text-xs text-white/70 mt-0.5">
                      {{ ev.materia }} · Grupo {{ ev.grupo }} · {{ ev.tipo }} ({{ ev.codigo }})
                    </p>
                  }
                </div>
              </div>
              <button (click)="cerrarModalHistorialGeneraciones()" [disabled]="restaurandoGeneracion()" aria-label="Cerrar historial" title="Cerrar" class="h-8 w-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer disabled:opacity-40">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <!-- Body scrollable -->
            <div class="p-5 space-y-4 overflow-y-auto flex-1">
              <!-- Notice box -->
              <div class="rounded-xl border border-purple-200 bg-purple-50/70 p-3.5 text-xs text-purple-950 leading-relaxed flex gap-3 items-start">
                <i class="pi pi-info-circle text-purple-700 text-base mt-0.5 shrink-0"></i>
                <div class="space-y-1">
                  <p class="font-bold">Auditoría y restauración de versiones de examen:</p>
                  <p class="text-[11px] text-purple-900">
                    Muestra todos los trabajos de generación ejecutados. La <strong>versión activa</strong> es la que coincide actualmente con la base de datos.
                    Si se generó un nuevo lote por error tras la impresión física, puedes <strong>restaurar la versión anterior</strong>.
                    El sistema restablecerá la nómina de estudiantes con sus variantes originales y, si ya existen cartillas escaneadas en OMR,
                    sincronizará la letra de variante y las recalificará automáticamente contra su clave correcta.
                  </p>
                </div>
              </div>

              <!-- Loading state -->
              @if (cargandoHistorialGeneraciones()) {
                <div class="py-16 text-center text-xs text-muted-foreground">
                  <i class="pi pi-spin pi-spinner text-purple-700 text-2xl"></i>
                  <p class="mt-3 font-bold text-foreground">Consultando historial de generaciones...</p>
                </div>
              } @else if (historialGeneraciones().length === 0) {
                <div class="py-12 text-center text-muted-foreground text-xs font-semibold">
                  <i class="pi pi-inbox text-3xl mb-2 block opacity-40"></i>
                  No se registraron trabajos de generación previos para esta evaluación.
                </div>
              } @else {
                <div class="space-y-3">
                  @for (job of historialGeneraciones(); track job.jobId; let idx = $index) {
                    <div class="rounded-xl border transition-all"
                         [ngClass]="job.esVersionActiva ? 'border-emerald-400 bg-emerald-50/30' : 'border-border bg-card'">
                      <!-- Card header / summary -->
                      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="space-y-1 flex-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="font-bold text-xs text-foreground">Versión #{{ historialGeneraciones().length - idx }}</span>
                            <span class="font-mono text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border" title="Job ID">{{ job.jobId }}</span>
                            @if (job.esVersionActiva) {
                              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
                                <i class="pi pi-check-circle text-[10px]"></i> Versión Activa en BD
                              </span>
                            } @else {
                              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-muted-foreground bg-muted border border-border">
                                Versión Anterior
                              </span>
                            }
                            <span [class]="job.estado === 'COMPLETADO' ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-amber-700 bg-amber-50 border-amber-200'"
                                  class="text-[9px] font-bold uppercase px-2 py-0.5 rounded border">
                              {{ job.estado }}
                            </span>
                          </div>

                          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1">
                            <span><i class="pi pi-calendar mr-1"></i>{{ formatearFechaHoraAuditoria(job.solicitadoEn) }}</span>
                            <span><i class="pi pi-users mr-1"></i><strong>{{ job.totalEstudiantes }}</strong> estudiantes</span>
                            <span><i class="pi pi-file mr-1"></i><strong>{{ job.totalVariantes }}</strong> variantes</span>
                          </div>
                        </div>

                        <!-- Card actions -->
                        <div class="flex items-center gap-2 shrink-0">
                          <button
                            (click)="toggleExpandirEstudiantes(job.jobId)"
                            class="px-3 py-1.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs">
                            <i class="pi" [class.pi-chevron-down]="jobIdExpandido() !== job.jobId" [class.pi-chevron-up]="jobIdExpandido() === job.jobId"></i>
                            <span>{{ jobIdExpandido() === job.jobId ? 'Ocultar nómina' : 'Ver nómina (' + job.totalEstudiantes + ')' }}</span>
                          </button>

                          @if (!job.esVersionActiva) {
                            <button
                              (click)="restaurarVersionGeneracion(job)"
                              [disabled]="restaurandoGeneracion()"
                              class="px-3 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-xs">
                              <i class="pi" [class.pi-spin]="restaurandoGeneracion()" [class.pi-spinner]="restaurandoGeneracion()" [class.pi-undo]="!restaurandoGeneracion()"></i>
                              <span>Restaurar esta versión</span>
                            </button>
                          } @else {
                            <div class="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black flex items-center gap-1.5">
                              <i class="pi pi-check"></i>
                              <span>Activa</span>
                            </div>
                          }
                        </div>
                      </div>

                      <!-- Expandable student roster -->
                      @if (jobIdExpandido() === job.jobId) {
                        <div class="border-t border-border bg-muted/20 p-3 animate-fade-in">
                          <div class="text-[11px] font-bold text-muted-foreground mb-2 flex items-center justify-between">
                            <span>Nómina de estudiantes y variantes asignadas en este trabajo:</span>
                            <span class="font-mono text-[10px]">{{ job.mapeos.length }} registros</span>
                          </div>
                          @if (job.mapeos.length > 0) {
                            <div class="max-h-56 overflow-y-auto rounded-lg border border-border divide-y divide-border bg-background text-xs">
                              <div class="grid grid-cols-[100px_1fr_90px] gap-2 px-3 py-2 bg-muted/60 text-[10px] font-black uppercase text-muted-foreground sticky top-0">
                                <span>Código</span>
                                <span>Estudiante</span>
                                <span class="text-center">Variante</span>
                              </div>
                              @for (m of job.mapeos; track m.codigoEstudiante) {
                                <div class="grid grid-cols-[100px_1fr_90px] gap-2 px-3 py-2 items-center">
                                  <span class="font-mono font-bold">{{ m.codigoEstudiante }}</span>
                                  <span class="truncate font-medium">{{ m.nombres }} {{ m.apellidoPaterno || '' }} {{ m.apellidoMaterno || '' }}</span>
                                  <div class="text-center">
                                    <span class="px-2 py-0.5 rounded font-mono font-black text-[10px] bg-purple-100 text-purple-800 border border-purple-200">
                                      Tipo {{ m.letraVariante }}
                                    </span>
                                  </div>
                                </div>
                              }
                            </div>
                          } @else {
                            <div class="text-xs text-muted-foreground py-2 text-center">No hay detalle de mapeos en el registro.</div>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Footer -->
            <div class="bg-muted/40 border-t border-border p-4 flex justify-between items-center shrink-0">
              <span class="text-[11px] text-muted-foreground">
                <i class="pi pi-shield mr-1 text-purple-700"></i> Acción reservada exclusivamente para el Administrador del Sistema.
              </span>
              <button (click)="cerrarModalHistorialGeneraciones()" [disabled]="restaurandoGeneracion()" class="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold text-foreground cursor-pointer disabled:opacity-50">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 4: VISOR OFICIAL DE EXAMEN PERSONALIZADO -->
      @if (dialogVisorExamen()) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl max-w-6xl w-full shadow-2xl overflow-hidden animate-scale-in my-4 max-h-[96vh] flex flex-col">
            
            <!-- Cabecera Visor -->
            <div class="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-950 text-white p-4 flex flex-wrap items-center justify-between gap-3 shadow-md shrink-0 print:hidden">
              <div class="flex items-center gap-3">
                <div class="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center font-black text-white text-sm">
                  <i class="pi pi-file-pdf"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black tracking-tight leading-tight">
                    [{{ evaluacionActivaVisor()?.codigo }}] {{ evaluacionActivaVisor()?.materia }}
                  </h3>
                  <div class="flex items-center gap-2 text-[11px] text-white/80 font-medium mt-0.5">
                    <span>Grupo: {{ evaluacionActivaVisor()?.grupo }}</span>
                    <span>·</span>
                    <span class="font-bold text-amber-300">{{ evaluacionActivaVisor()?.tipo }}</span>
                    <span>·</span>
                <span>30 Preguntas (5 Opciones A-E)</span>
                    <span>·</span>
                    <span class="font-mono text-purple-200">PDF oficial</span>
                  </div>
                </div>
              </div>

              <!-- Pestañas del Visor -->
              <div class="flex items-center gap-1.5 bg-black/40 p-1 rounded-xl border border-white/10">
                <button 
                  (click)="tabVisorActiva.set('examen')"
                  [class]="tabVisorActiva() === 'examen' ? 'bg-purple-700 text-white font-black shadow-xs' : 'text-white/70 hover:text-white'"
                  class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer">
                  <i class="pi pi-book"></i>
                    <span>Cuadernillo de examen</span>
                </button>

                <button 
                  (click)="tabVisorActiva.set('patron')"
                  [class]="tabVisorActiva() === 'patron' ? 'bg-purple-700 text-white font-black shadow-xs' : 'text-white/70 hover:text-white'"
                  class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer">
                  <i class="pi pi-check-square"></i>
                  <span>Patrón oficial</span>
                </button>
              </div>

              <!-- Acciones heredadas del visor; el flujo actual abre únicamente el PDF generado. -->
              <div class="flex items-center gap-2">
                <!-- Botón 1: Abrir PDF oficial -->
                <button 
                  (click)="abrirPdfTypstOficial()"
                  class="bg-purple-600 hover:bg-purple-500 text-white font-black text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-md transition-transform hover:scale-102 cursor-pointer">
                  <i class="pi pi-file-pdf"></i>
                  <span>Abrir PDF oficial</span>
                </button>

                <!-- Botón 2: Imprimir Ventana Limpia -->
                <button 
                  (click)="imprimirVentanaLimpia()"
                  class="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-md transition-transform hover:scale-102 cursor-pointer">
                  <i class="pi pi-print"></i>
                  <span>Imprimir Cuadernillo</span>
                </button>

                <button 
                  (click)="cerrarVisorExamen()" 
                  class="text-white/80 hover:text-white p-2 text-base cursor-pointer">
                  <i class="pi pi-times"></i>
                </button>
              </div>
            </div>

            <!-- Selector de Estudiante & Controles Tipográficos en Vivo -->
            <div class="bg-muted/60 border-b border-border px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
              <div class="flex items-center gap-2">
                <span class="text-xs font-black text-foreground uppercase tracking-wider">
                  Estudiante:
                </span>
                <select 
                  [ngModel]="estudianteSeleccionadoIdx()"
                  (ngModelChange)="estudianteSeleccionadoIdx.set($event); modoUnificado.set(false)"
                  class="bg-card border border-border text-foreground font-bold text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-primary">
                  @for (est of estudiantesInscritos(); track est.codigo; let idx = $index) {
                    <option [value]="idx">
                      [{{ est.codigo }}] {{ est.nombres }} {{ est.apellido1 }} {{ est.apellido2 }}
                    </option>
                  }
                </select>

                <button 
                  (click)="abrirCuadernilloMasterTypst()"
                  class="bg-indigo-700 hover:bg-indigo-800 text-white font-black px-3.5 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer ml-2 shadow-xs">
                  <i class="pi pi-print"></i>
                  <span>Cuadernillo Master de Impresión (Todos los Estudiantes)</span>
                </button>
              </div>

              <!-- Archivos Oficiales en Carpeta Bases -->
              <div class="flex items-center gap-2 text-xs font-bold">
                <button 
                  (click)="abrirPatronPdfTypst()"
                  class="bg-card border border-border hover:bg-muted px-2.5 py-1 rounded-lg text-foreground flex items-center gap-1 text-[11px]">
                  <i class="pi pi-check text-emerald-600"></i>
                  <span>Patrón PDF</span>
                </button>

                <button 
                  (click)="descargarRemarkExcelOficial()"
                  class="bg-card border border-border hover:bg-muted px-2.5 py-1 rounded-lg text-foreground flex items-center gap-1 text-[11px]">
                  <i class="pi pi-file-excel text-emerald-600"></i>
                  <span>Remark Excel</span>
                </button>
              </div>
            </div>

            <!-- Contenido del Visor de Examen -->
            <div id="area-impresion-examen" class="p-6 overflow-y-auto max-h-[72vh] space-y-6 bg-muted/20 print:p-0 print:bg-white print:overflow-visible print:max-h-none">
              
              <!-- 1. VISTA DEL CUADERNILLO PERSONALIZADO -->
              @if (tabVisorActiva() === 'examen') {
                @for (estudianteItem of (modoUnificado() ? estudiantesInscritos() : [getEstudianteActivo()]); track estudianteItem?.codigo; let i = $index) {
                  @if (estudianteItem) {
                    @let varComp = getVarianteParaEstudiante(estudianteItem);

                    @if (varComp) {
                    <div
                      [style.font-family]="paramTipoFuente"
                      [style.font-size.pt]="paramTamanoFuente"
                      [style.line-height]="paramEspaciado"
                      class="max-w-4xl mx-auto bg-white text-slate-950 p-6 sm:p-8 rounded-xl shadow-lg border border-slate-300 mb-8 print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-none">
                      
                      <!-- ========================================== -->
                      <!-- PÁGINA 1: CABECERA + DATOS + CUESTIONARIO -->
                      <!-- ========================================== -->
                      <div class="space-y-3 min-h-[920px] print:min-h-[1020px] print:break-after-page mb-8 pb-4 border-b-2 border-slate-300 print:border-none">
                        
                        <!-- 1. Cabecera Oficial UNITEPC -->
                        <div class="border-2 border-slate-900 text-xs">
                          <div class="grid grid-cols-12">
                            <div class="col-span-3 border-r-2 border-slate-900 p-2 flex flex-col items-center justify-center bg-slate-50">
                              <div class="flex items-center gap-1.5 font-black text-purple-950 text-sm">
                                <span class="text-amber-500 text-lg">▲</span>
                                <span>UNITEPC</span>
                              </div>
                              <span class="text-[7.5px] font-bold text-slate-500 uppercase tracking-tighter">Universidad Privada</span>
                            </div>
                            <div class="col-span-9 p-2 text-center flex flex-col justify-center">
                              <h1 class="font-black uppercase text-slate-950 tracking-wide text-xs">
                                UNIVERSIDAD TÉCNICA PRIVADA COSMOS
                              </h1>
                              <p class="font-bold text-slate-700 uppercase text-[10px] mt-0.5">
                                GESTIÓN 2-2026
                              </p>
                              <div class="w-full border-t border-slate-900 my-1"></div>
                              <h2 class="font-black uppercase text-purple-950 text-[11px]">
                                EVALUACIÓN TEÓRICA {{ evaluacionActivaVisor()?.tipo | uppercase }}
                              </h2>
                            </div>
                          </div>
                        </div>

                        <!-- 2. Ficha de Datos del Estudiante -->
                        <div class="border border-slate-900 text-[10px] font-sans">
                          <div class="grid grid-cols-12 border-b border-slate-900 p-1.5 font-bold">
                            <div class="col-span-7 border-r border-slate-900">
                              <span class="text-slate-600 font-normal">NOMBRE:</span> 
                              <span class="text-slate-950 font-black ml-1 uppercase">
                                {{ estudianteItem.nombres }} {{ estudianteItem.apellido1 }} {{ estudianteItem.apellido2 }}
                              </span>
                            </div>
                            <div class="col-span-5 pl-2">
                              <span class="text-slate-600 font-normal">CARRERA:</span> 
                              <span class="text-slate-950 font-black ml-1 uppercase">AUDITORÍA / CONTADURÍA</span>
                            </div>
                          </div>

                          <div class="grid grid-cols-12 border-b border-slate-900 p-1.5 font-bold">
                            <div class="col-span-7 border-r border-slate-900">
                              <span class="text-slate-600 font-normal">MATERIA:</span> 
                              <span class="text-slate-950 ml-1">[{{ evaluacionActivaVisor()?.codigo }}] {{ evaluacionActivaVisor()?.materia }}</span>
                            </div>
                            <div class="col-span-5 pl-2 flex justify-between">
                              <div><span class="text-slate-600 font-normal">GRUPO:</span> <span class="text-slate-950 ml-1 font-mono">{{ evaluacionActivaVisor()?.grupo }}</span></div>
                              <div><span class="text-slate-600 font-normal">SEMESTRE:</span> <span class="text-slate-950 ml-1">3</span></div>
                            </div>
                          </div>

                          <div class="grid grid-cols-12 border-b border-slate-900 p-1.5 font-bold">
                            <div class="col-span-7 border-r border-slate-900">
                              <span class="text-slate-600 font-normal">DOCENTE:</span> 
                              <span class="text-slate-950 ml-1">{{ evaluacionActivaVisor()?.docenteNombre }}</span>
                            </div>
                            <div class="col-span-5 pl-2">
                              <span class="text-slate-600 font-normal">EXAMEN:</span> 
                              <span class="text-purple-900 font-black ml-1 uppercase">{{ evaluacionActivaVisor()?.tipo }}</span>
                            </div>
                          </div>

                          <div class="grid grid-cols-12 border-b border-slate-900 p-1.5 font-bold">
                            <div class="col-span-7 border-r border-slate-900">
                              <span class="text-slate-600 font-normal">FECHA:</span> 
                              <span class="text-slate-950 ml-1">{{ evaluacionActivaVisor()?.fechaDisplay || evaluacionActivaVisor()?.fecha }}</span>
                            </div>
                            <div class="col-span-5 pl-2">
                              <span class="text-slate-600 font-normal">HORA:</span> 
                              <span class="text-slate-950 ml-1 font-mono">08:15:00 - 09:45:00</span>
                            </div>
                          </div>

                          <div class="grid grid-cols-12 p-1.5 font-bold">
                            <div class="col-span-7 border-r border-slate-900 flex items-end">
                              <span class="text-slate-600 font-normal">FIRMA DEL ESTUDIANTE:</span>
                              <div class="flex-1 border-b border-dotted border-slate-500 ml-2 mb-1"></div>
                            </div>
                            <div class="col-span-5 pl-2 text-center">
                              <div class="text-[8px] text-slate-500 font-bold uppercase">CÓDIGO:</div>
                              <div class="text-sm font-black font-mono text-slate-950">{{ estudianteItem.codigo }}</div>
                            </div>
                          </div>
                        </div>

                        <!-- La hoja de respuestas se entrega por separado en el formato institucional preimpreso. -->
                        <div class="p-3 bg-amber-50 border border-amber-200 rounded text-[10px] text-amber-950 leading-tight font-sans">
                          <strong>HOJA DE RESPUESTAS:</strong> Este cuadernillo no incluye una hoja de respuestas. Las respuestas se registran en la hoja individual institucional entregada por separado.
                        </div>

                      </div>

                      <!-- ========================================== -->
                      <!-- PÁGINA 2 EN ADELANTE: CUESTIONARIO OFICIAL (30 REACTIVOS: 7F + 16M + 7D) -->
                      <!-- ========================================== -->
                      <div class="space-y-5 pt-2">
                        
                        <!-- Encabezado de Página 2 -->
                        <div class="flex items-center justify-between text-xs text-slate-500 border-b border-slate-300 pb-1">
                          <span class="font-black uppercase text-slate-700">
                            {{ estudianteItem.nombres }} {{ estudianteItem.apellido1 }} {{ estudianteItem.apellido2 }} · {{ estudianteItem.codigo }}
                          </span>
                          <span class="font-mono">Pág. 1</span>
                        </div>

                        <div class="text-center space-y-1 pt-2">
                          <h2 class="text-sm font-black uppercase text-slate-950 tracking-wide">
                            CUESTIONARIO DE PREGUNTAS ({{ varComp.todasLasPreguntas.length }} PREGUNTAS)
                          </h2>
                          <hr class="border-t-2 border-slate-900 mt-2" />
                        </div>

                        <!-- Cuestionario de Preguntas -->
                        <div class="space-y-4">
                          <div>
                            <h3 class="font-black text-xs uppercase text-slate-950">SELECCIÓN DE LA MEJOR RESPUESTA (Preguntas 1 a {{ varComp.todasLasPreguntas.length }})</h3>
                            <p class="text-[11px] italic text-slate-600">Lea cuidadosamente cada enunciado y elija una sola respuesta entre las opciones disponibles.</p>
                          </div>

                          <div class="space-y-3">
                            @for (preg of varComp.todasLasPreguntas; track preg.numero) {
                              <div class="space-y-1 p-2 bg-slate-50/50 rounded border border-slate-100">
                                <div class="font-bold text-slate-950 text-xs leading-snug">
                                  {{ preg.numero }}. {{ preg.enunciado }}
                                </div>
                                <div class="space-y-0.5 text-slate-800 text-[11px] pl-4">
                                  @for (op of preg.opciones; track op.letra) {
                                    <div class="leading-tight">
                                      <strong>{{ op.letra }})</strong> {{ op.texto }}
                                    </div>
                                  }
                                </div>
                              </div>
                            }
                          </div>
                        </div>

                        <div class="mt-8 p-3 border-2 border-dashed border-slate-400 rounded-lg text-center bg-slate-50 space-y-1">
                          <div class="font-black text-xs uppercase text-slate-900">
                            *** FIN DE LA EVALUACIÓN OFICIAL ({{ varComp.todasLasPreguntas.length }} PREGUNTAS) ***
                          </div>
                          <p class="text-[10px] text-slate-600">
                            Verifique que todas sus {{ varComp.todasLasPreguntas.length }} respuestas se encuentren registradas en la <strong>hoja individual de respuestas</strong> entregada por separado.
                          </p>
                        </div>
                      </div>

                    </div>
                    } @else {
                      <div class="max-w-4xl mx-auto p-6 rounded-xl border border-dashed border-amber-300 bg-amber-50 text-amber-900 text-xs">
                        No existe una variante oficial persistida para este estudiante. Genere el examen desde el banco validado antes de visualizarlo.
                      </div>
                    }
                  }
                }
              }

              <!-- 2. VISTA PATRÓN OFICIAL DE CLAVES -->
              @if (tabVisorActiva() === 'patron') {
                @for (patronItem of variantesCompiladas(); track patronItem?.tipo) {
                  <div class="max-w-4xl mx-auto bg-white text-slate-950 p-6 sm:p-8 rounded-xl shadow-lg border border-slate-300 font-sans mb-8">
                    <div class="flex items-center justify-between border-b-4 border-purple-900 pb-2 mb-3">
                      <div>
                        <h1 class="text-sm font-black uppercase text-purple-950">UNIVERSIDAD TÉCNICA PRIVADA COSMOS</h1>
                        <h2 class="text-xs font-bold text-slate-800">PATRÓN OFICIAL DE RESPUESTAS ({{ patronItem.todasLasPreguntas?.length || 30 }} PREGUNTAS) · {{ evaluacionActivaVisor()?.tipo }}</h2>
                      </div>
                    </div>

                    <div class="grid grid-cols-12 gap-3 border-b-2 border-slate-800 pb-3 mb-4 text-xs font-bold">
                      <div class="col-span-6 space-y-0.5">
                        <div>Materia: {{ evaluacionActivaVisor()?.materia }}</div>
                        <div>Docente: {{ evaluacionActivaVisor()?.docenteNombre }}</div>
                        <div>Grupo: {{ evaluacionActivaVisor()?.grupo }} · Fecha: {{ evaluacionActivaVisor()?.fechaDisplay || evaluacionActivaVisor()?.fecha }}</div>
                      </div>
                      <div class="col-span-3 border-2 border-slate-800 rounded-lg p-2 text-center h-20 flex flex-col justify-between">
                        <span class="text-[8px] uppercase font-bold text-slate-600">FIRMA DOCENTE</span>
                        <span class="text-[8px] border-t border-dashed border-slate-400">Firma Titular</span>
                      </div>
                      <div class="col-span-3 border-2 border-slate-800 rounded-lg p-2 text-center h-20 flex flex-col justify-between">
                        <span class="text-[8px] uppercase font-bold text-slate-600">SELLO DE CARRERA</span>
                        <span class="text-[8px] border-t border-dashed border-slate-400">Sello Jefatura</span>
                      </div>
                    </div>

                    <!-- 60 Claves Oficiales -->
                    <div class="grid grid-cols-4 sm:grid-cols-6 gap-2 p-3 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono">
                      @for (n of getNumerosRango(1, 60); track n) {
                        <div class="flex items-center justify-between border-b border-slate-200 py-1 px-2 bg-white rounded">
                          <span class="font-bold text-slate-700">{{ n }}.</span>
                          <span class="font-black text-purple-900 bg-purple-100 px-1.5 py-0.2 rounded">
                            {{ patronItem.patronClaves[n] || 'A' }}
                          </span>
                        </div>
                      }
                    </div>

                    <div class="mt-4 flex justify-end gap-2">
                      <button 
                        (click)="abrirPatronPdfTypst()"
                        class="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs">
                        <i class="pi pi-file-pdf"></i>
                        <span>Abrir patrón PDF oficial</span>
                      </button>
                      
                      <button 
                        (click)="descargarRemarkExcelOficial()"
                        class="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs">
                        <i class="pi pi-file-excel"></i>
                        <span>Exportar Remark Excel (.xlsx)</span>
                      </button>
                    </div>
                  </div>
                }
              }

            </div>

            <!-- Footer Visor -->
            <div class="bg-muted/60 border-t border-border p-3 flex items-center justify-between shrink-0 print:hidden">
              <span class="text-xs font-mono text-muted-foreground">
                Documentos oficiales generados y persistidos para la evaluación seleccionada
              </span>
              <div class="flex items-center gap-2">
                <button 
                  (click)="abrirPdfTypstOficial()"
                  class="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs">
                  <i class="pi pi-file-pdf"></i>
                  <span>Abrir PDF oficial</span>
                </button>
                <button 
                  (click)="imprimirVentanaLimpia()"
                  class="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs">
                  <i class="pi pi-print"></i>
                  <span>Imprimir</span>
                </button>
                <button 
                  (click)="cerrarVisorExamen()"
                  class="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer">
                  Cerrar Visor
                </button>
              </div>
            </div>

          </div>
        </div>
      }

      <!-- MODAL 5: REESTABLECIMIENTO -->
      @if (evaluacionSeleccionadaParaReestablecer()) {
        <div class="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-black">
                  <i class="pi pi-refresh text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Restablecer Evaluación a 'Validado'</h3>
                  <p class="text-xs text-muted-foreground">[{{ evaluacionSeleccionadaParaReestablecer()?.codigo }}] {{ evaluacionSeleccionadaParaReestablecer()?.materia }}</p>
                </div>
              </div>
              <button (click)="cancelarReestablecimiento()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer"><i class="pi pi-times"></i></button>
            </div>

            <div class="space-y-3 text-xs">
              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Motivo del Reestablecimiento *</label>
              <textarea [(ngModel)]="motivoReestablecimiento" rows="3" placeholder="Especifique el motivo..." class="w-full bg-muted border border-border rounded-xl p-3 text-xs font-medium text-foreground outline-none"></textarea>
            </div>

            <div class="flex justify-end gap-2 pt-2 border-t border-border">
              <button (click)="cancelarReestablecimiento()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cancelar</button>
              <button [disabled]="!motivoReestablecimiento.trim() || restableciendo()" (click)="confirmarReestablecimiento()" class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer">{{ restableciendo() ? 'Restableciendo...' : 'Confirmar Restablecimiento a Validado' }}</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 5B: RESTAURACIÓN / DESHACER RESTABLECIMIENTO -->
      @if (evaluacionSeleccionadaParaRestaurar()) {
        <div class="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <div class="flex items-start justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-black">
                  <i class="pi pi-undo text-base"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Restaurar Evaluación a '{{ evaluacionSeleccionadaParaRestaurar()?.estadoPrevioRestablecimiento || 'Entregado' }}'</h3>
                  <p class="text-xs text-muted-foreground">[{{ evaluacionSeleccionadaParaRestaurar()?.codigo }}] {{ evaluacionSeleccionadaParaRestaurar()?.materia }}</p>
                </div>
              </div>
              <button (click)="cancelarRestauracion()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer"><i class="pi pi-times"></i></button>
            </div>

            <div class="space-y-3 text-xs">
              <div class="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-950 text-xs space-y-1">
                <div class="font-bold flex items-center gap-1.5"><i class="pi pi-shield"></i> Examen y banco protegidos</div>
                <p class="text-[11px] text-emerald-800">
                  Esta acción revierte el restablecimiento erróneo y restituye el estado a <strong>{{ evaluacionSeleccionadaParaRestaurar()?.estadoPrevioRestablecimiento || 'Entregado' }}</strong>. Las variantes Typst, patrones de respuesta y cartillas impresas se mantienen intactas.
                </p>
              </div>

              <label class="block text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Motivo de la Restauración (Opcional)</label>
              <textarea [(ngModel)]="motivoRestauracion" rows="2" placeholder="Deshacer restablecimiento por error..." class="w-full bg-muted border border-border rounded-xl p-3 text-xs font-medium text-foreground outline-none"></textarea>
            </div>

            <div class="flex justify-end gap-2 pt-2 border-t border-border">
              <button (click)="cancelarRestauracion()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cancelar</button>
              <button [disabled]="restaurando()" (click)="confirmarRestauracion()" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer">
                {{ restaurando() ? 'Restaurando...' : ('Confirmar Restauración a ' + (evaluacionSeleccionadaParaRestaurar()?.estadoPrevioRestablecimiento || 'Entregado')) }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 6: BITÁCORA -->
      @if (evaluacionSeleccionadaParaBitacora()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <div class="flex items-start justify-between border-b border-border pb-3">
              <h3 class="text-sm font-black text-foreground">Bitácora de Trazabilidad</h3>
              <button (click)="cerrarBitacora()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer"><i class="pi pi-times"></i></button>
            </div>
            <div class="p-3 bg-muted/40 rounded-xl text-xs">
              <div class="font-bold text-foreground">{{ evaluacionSeleccionadaParaBitacora()?.codigo }} · {{ evaluacionSeleccionadaParaBitacora()?.materia }}</div>
              <div class="text-[10px] text-muted-foreground">{{ evaluacionSeleccionadaParaBitacora()?.tipo }} · {{ evaluacionSeleccionadaParaBitacora()?.grupo }} · Estado actual: {{ evaluacionSeleccionadaParaBitacora()?.estado }}</div>
            </div>
            @if (cargandoBitacora()) {
              <div class="py-8 text-center text-xs font-bold text-muted-foreground">
                <i class="pi pi-spin pi-spinner text-xl text-purple-700"></i>
                <p class="mt-2">Cargando actividades...</p>
              </div>
            } @else if (errorBitacora()) {
              <div class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">{{ errorBitacora() }}</div>
            } @else if (auditoriaBitacora().length === 0) {
              <div class="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">Todavía no hay actividades registradas para este rol de examen.</div>
            } @else {
              <div class="max-h-[52vh] overflow-y-auto space-y-2 pr-1">
                @for (evento of auditoriaBitacora(); track evento.id) {
                  <div class="rounded-xl border border-border bg-card p-3 shadow-2xs">
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <div class="text-xs font-black text-foreground">{{ descripcionAuditoria(evento) }}</div>
                        <div class="mt-1 text-[10px] text-muted-foreground">
                          {{ etapaAuditoria(evento) }}
                        </div>
                      </div>
                      <i class="pi pi-clock shrink-0 text-purple-700"></i>
                    </div>
                    <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-mono text-muted-foreground">
                      <span><i class="pi pi-calendar mr-1"></i>{{ formatearFechaHoraAuditoria(evento.fechaEvento) }}</span>
                      <span><i class="pi pi-user mr-1"></i>{{ evento.usuario || 'Sistema' }}</span>
                    </div>
                    @if (detalleAuditoria(evento)) {
                      <div class="mt-2 rounded-lg bg-muted/50 px-2.5 py-2 text-[10px] text-muted-foreground">{{ detalleAuditoria(evento) }}</div>
                    }
                    @if (evento.accion === 'RESTABLECIMIENTO_A_VALIDADO' && evaluacionSeleccionadaParaBitacora()?.etapa === 'Validado') {
                      <div class="mt-2 flex justify-end">
                        <button (click)="solicitarRestauracion(evaluacionSeleccionadaParaBitacora()!)" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer shadow-xs transition-colors">
                          <i class="pi pi-undo text-[10px]"></i> Restaurar a {{ evento.etapaOrigen || 'Entregado' }}
                        </button>
                      </div>
                    }
                  </div>
                }
              </div>
            }
            <div class="flex justify-end pt-2 border-t border-border">
              <button (click)="cerrarBitacora()" class="px-4 py-2 rounded-xl bg-muted hover:bg-border text-xs font-bold text-foreground cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL 8: REPORTE DIARIO DE SEGUIMIENTO (SEA-DOC-04) -->
      @if (dialogReporteDiario()) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl max-w-6xl w-full shadow-2xl overflow-hidden animate-scale-in my-4 max-h-[96vh] flex flex-col">
            <div class="bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3 shadow-md shrink-0">
              <h3 class="text-sm font-black">Planilla Oficial de Control de Entrega y Recepción (Diario)</h3>
              <div class="flex items-center gap-2">
                <button (click)="imprimirListaSeguimientoDiario()" class="bg-purple-600 hover:bg-purple-500 text-white font-black text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs cursor-pointer">
                  <i class="pi pi-file-pdf"></i>
                  <span>Generar PDF</span>
                </button>
                <button (click)="cerrarModalReporteDiario()" class="text-white/80 hover:text-white p-2 text-base cursor-pointer"><i class="pi pi-times"></i></button>
              </div>
            </div>
            <div class="p-6 overflow-y-auto max-h-[80vh] space-y-4 bg-muted/20">
              <div class="bg-white text-slate-950 p-6 rounded-xl shadow-lg border border-slate-300 font-sans">
                <div class="flex items-start justify-between gap-4 border-b-2 border-indigo-900 pb-3">
                  <div><p class="text-[10px] font-black uppercase tracking-[0.18em] text-indigo-800">Sistema de Evaluaciones UNITEPC</p><h2 class="mt-1 text-sm font-black uppercase">Reporte diario de seguimiento</h2><p class="mt-1 text-[10px] text-slate-500">Control de entrega y recepción de evaluaciones</p></div>
                  <div class="text-right text-[10px] text-slate-500"><strong class="block text-slate-900">Fecha: {{ formatearFechaReporteDiario() }}</strong><span>{{ evaluacionesParaReporteDiario().length }} evaluaciones</span></div>
                </div>
                <div class="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[10px]"><span><strong class="text-slate-500">CAMPUS</strong><br>{{ campusSeleccionado()?.name || 'Todos' }}</span><span><strong class="text-slate-500">SEDE</strong><br>{{ sedeSeleccionada()?.name || 'Todas' }}</span><span><strong class="text-slate-500">CARRERA</strong><br>{{ etiquetaCarreraSeleccionada() }}</span><span><strong class="text-slate-500">PARCIAL</strong><br>{{ filtroParcial }}</span></div>
                <div class="mt-4 overflow-x-auto"><table class="w-full text-[10px]"><thead><tr class="bg-indigo-950 text-white text-left uppercase tracking-wide"><th class="p-2.5 text-center">N°</th><th class="p-2.5">Hora</th><th class="p-2.5">Materia / grupo</th><th class="p-2.5">Docente</th><th class="p-2.5 text-center">Modalidad</th><th class="p-2.5 text-center">Recojo</th><th class="p-2.5 text-center">Cant.</th><th class="p-2.5">Firma</th><th class="p-2.5 text-center">Dev.</th><th class="p-2.5 text-center">Cant.</th><th class="p-2.5">Firma</th><th class="p-2.5">Observaciones</th></tr></thead><tbody>@for (item of evaluacionesParaReporteDiario(); track item.id) {<tr class="border-b border-slate-200 align-middle"><td class="p-2.5 text-center font-bold">{{ $index + 1 }}</td><td class="p-2.5 font-mono font-bold">{{ item.hora || item.horario || '-' }}</td><td class="p-2.5"><strong>{{ item.codigo }} - {{ item.materia }}</strong><br><span class="text-[9px] text-slate-500">{{ item.carreraNombre || item.careerCode }} - <strong class="text-slate-900">{{ item.grupo }}</strong></span></td><td class="p-2.5">{{ item.docenteNombre || '-' }}</td><td class="p-2.5 text-center">{{ etiquetaModalidad(item) }}</td><td class="p-2.5"></td><td class="p-2.5"></td><td class="p-2.5"></td><td class="p-2.5"></td><td class="p-2.5"></td><td class="p-2.5"></td><td class="p-2.5"></td></tr>} @if (!evaluacionesParaReporteDiario().length) {<tr><td colspan="12" class="p-5 text-center text-slate-500">No hay evaluaciones para la fecha seleccionada.</td></tr>}</tbody></table></div>
              </div>
            </div>
            <div class="bg-muted/60 border-t border-border p-3 flex items-center justify-end shrink-0">
              <button (click)="cerrarModalReporteDiario()" class="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      @if (evaluacionSeleccionadaCartillas(); as evaluacionCartillas) {
        <div class="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-4xl w-full max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center"><i class="pi pi-id-card text-lg"></i></div>
                <div>
                  <h3 class="text-sm font-black text-foreground">{{ evaluacionCartillas.modalidad === 'PRESENCIAL_SIN_CARTILLA' ? 'Lista de firmas' : 'Marcas OMR y lista de estudiantes' }}</h3>
                  <p class="text-xs text-muted-foreground">{{ evaluacionCartillas.codigo }} · {{ evaluacionCartillas.grupo }} · {{ evaluacionCartillas.modalidad === 'PRESENCIAL_SIN_CARTILLA' ? 'el examen sin cartilla no requiere impresión de marcas OMR.' : 'documentos independientes para imprimir.' }}</p>
                </div>
              </div>
              <button (click)="cerrarGestionCartillas()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button>
            </div>
            <div class="p-5 space-y-4 overflow-y-auto">
              @if (cargandoCartillas()) {
                <div class="py-10 text-center text-xs font-bold text-muted-foreground"><i class="pi pi-spinner pi-spin text-primary mr-2"></i>Consultando nómina oficial...</div>
              } @else {
                @if (loteCartillasActual(); as preparacion) {
                  <div class="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-950 leading-relaxed flex gap-3 items-start">
                    <i class="pi pi-info-circle text-indigo-600 text-base mt-0.5"></i>
                    <span>La lista se consulta directamente del SEA. Puedes volver a generar {{ evaluacionCartillas.modalidad === 'PRESENCIAL_SIN_CARTILLA' ? 'el PDF de la lista' : 'cualquiera de los dos PDF' }} para obtener la información actualizada. Cada documento tiene su propia confirmación de impresión.</span>
                  </div>
                  @if (mostrarSeleccionRezagados() && (evaluacionCartillas.cantidadReprogramadosAgendados || 0) > 0) {
                    <div class="rounded-2xl border border-sky-300 bg-sky-50/80 p-3.5 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-start gap-2.5">
                        <i class="pi pi-calendar-clock text-sky-700 text-base mt-0.5"></i>
                        <div>
                          <div class="font-black">Agenda programada por Dirección de Carrera: {{ evaluacionCartillas.proximaFechaReprogramada }} · {{ evaluacionCartillas.proximoHorarioReprogramado }}</div>
                          <div class="text-[11px] text-sky-800">Los {{ evaluacionCartillas.cantidadReprogramadosAgendados }} estudiante(s) agendado(s) fueron pre-seleccionados automáticamente en la tabla inferior.</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        (click)="aplicarSeleccionAgendadosRezagados()"
                        class="px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[10px] font-black cursor-pointer">
                        Re-marcar Agendados
                      </button>
                    </div>
                  }
                   <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                     <div class="rounded-xl border border-border bg-muted/40 p-3"><span class="block text-[10px] uppercase font-bold text-muted-foreground">Estudiantes</span><strong class="text-lg text-foreground">{{ preparacion.totalCartillas }}</strong></div>
                     @if (evaluacionCartillas.modalidad === 'PRESENCIAL_CARTILLA') {
                       <div class="rounded-xl border border-border bg-muted/40 p-3"><span class="block text-[10px] uppercase font-bold text-muted-foreground">Marcas OMR</span><strong class="text-sm" [class.text-emerald-700]="preparacion.estadoImpresion === 'IMPRESO'" [class.text-amber-700]="preparacion.estadoImpresion === 'PENDIENTE'">{{ preparacion.estadoImpresion }}</strong></div>
                     }
                     <div class="rounded-xl border border-border bg-muted/40 p-3"><span class="block text-[10px] uppercase font-bold text-muted-foreground">Lista</span><strong class="text-sm" [class.text-emerald-700]="preparacion.estadoImpresionLista === 'IMPRESO'" [class.text-amber-700]="preparacion.estadoImpresionLista === 'PENDIENTE'">{{ preparacion.estadoImpresionLista }}</strong></div>
                     <div class="rounded-xl border border-border bg-muted/40 p-3"><span class="block text-[10px] uppercase font-bold text-muted-foreground">Formato</span><strong class="text-sm text-foreground">PDF de firmas</strong></div>
                   </div>
                  <div class="rounded-2xl border border-border overflow-hidden">
                    <div class="px-4 py-3 bg-muted/40 border-b border-border flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 class="text-xs font-black text-foreground">Lista de estudiantes</h4>
                        <p class="text-[11px] text-muted-foreground mt-0.5">Vista previa oficial para firmas y marcas OMR.</p>
                      </div>
                      <div class="flex items-center gap-2">
                        <button
                          (click)="sincronizarNominaOficial()"
                          [disabled]="sincronizandoNomina() || generandoCartillas() || generandoListaCartillas()"
                          class="px-3 py-1.5 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
                          title="Sincronizar nómina con el SEA por toma de grupos tardía">
                          <i class="pi" [class.pi-spin]="sincronizandoNomina()" [class.pi-spinner]="sincronizandoNomina()" [class.pi-sync]="!sincronizandoNomina()"></i>
                          <span>{{ sincronizandoNomina() ? 'Sincronizando...' : 'Sincronizar nómina (Toma de grupos)' }}</span>
                        </button>
                        @if (esEntornoLocal && (esResponsableEvaluaciones() || esAdministradorSistema())) {
                          @if (resolverClaveParcial(evaluacionCartillas.tipo) === '2DA_INSTANCIA') {
                            <button
                              (click)="simularHabilitadoSegundaInstanciaEnMarcas()"
                              [disabled]="sincronizandoNomina() || generandoCartillas() || generandoListaCartillas() || simulandoRezagado()"
                              class="px-2.5 py-1.5 rounded-xl border border-dashed border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
                              title="Simular en local que un estudiante real del grupo se habilitó para 2da Instancia e incorporarlo">
                              <i class="pi" [class.pi-spin]="simulandoRezagado()" [class.pi-spinner]="simulandoRezagado()" [class.pi-user-plus]="!simulandoRezagado()"></i>
                              <span>{{ simulandoRezagado() ? 'Simulando...' : '+ Simular habilitado 2da (Local)' }}</span>
                            </button>
                          } @else {
                            <button
                              (click)="simularRezagadoParaPruebas()"
                              [disabled]="sincronizandoNomina() || generandoCartillas() || generandoListaCartillas() || simulandoRezagado()"
                              class="px-2.5 py-1.5 rounded-xl border border-dashed border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
                              title="Herramienta de prueba local: simula la incorporación de un estudiante reprogramado para generar su examen">
                              <i class="pi" [class.pi-spin]="simulandoRezagado()" [class.pi-spinner]="simulandoRezagado()" [class.pi-user-plus]="!simulandoRezagado()"></i>
                              <span>{{ simulandoRezagado() ? 'Simulando...' : '+ Simular reprogramado (Pruebas)' }}</span>
                            </button>
                          }
                        }
                        <span class="px-2.5 py-1 rounded-full bg-background border border-border text-[10px] font-black text-muted-foreground">{{ preparacion.totalCartillas }} registros</span>
                      </div>
                    </div>
                    <div class="max-h-56 overflow-y-auto divide-y divide-border text-xs">
                      <div [class]="mostrarSeleccionRezagados() ? 'grid grid-cols-[28px_34px_92px_1fr_76px_132px_104px] gap-2 px-3 py-2 bg-background text-[10px] uppercase tracking-wide font-black text-muted-foreground sticky top-0' : 'grid grid-cols-[34px_96px_1fr_76px_132px_104px] gap-2 px-3 py-2 bg-background text-[10px] uppercase tracking-wide font-black text-muted-foreground sticky top-0'">
                        @if (mostrarSeleccionRezagados()) {
                          <span>Sel.</span>
                        }
                        <span>N°</span><span>Código</span><span>Estudiante</span><span class="text-center">Variante</span><span class="text-center">Examen</span><span>Observaciones</span>
                      </div>
                    @for (estudiante of preparacion.estudiantes; track estudiante.codigoEstudiante) {
                      <div [class]="mostrarSeleccionRezagados() ? 'grid grid-cols-[28px_34px_92px_1fr_76px_132px_104px] gap-2 px-3 py-2.5 items-center' : 'grid grid-cols-[34px_96px_1fr_76px_132px_104px] gap-2 px-3 py-2.5 items-center'">
                        @if (mostrarSeleccionRezagados()) {
                          <input
                            type="checkbox"
                            [checked]="estudiantesSeleccionadosRezagados().has(estudiante.codigoEstudiante)"
                            (change)="toggleEstudianteRezagado(estudiante.codigoEstudiante)"
                            class="rounded border-border text-primary focus:ring-primary cursor-pointer"
                            title="Seleccionar estudiante para generar nueva(s) variante(s)" />
                        }
                        <span class="font-mono text-muted-foreground">{{ estudiante.numeroOrden }}</span>
                        <span class="font-mono font-bold">{{ estudiante.codigoEstudiante }}</span>
                        <span class="truncate font-medium">
                          {{ estudiante.nombreCompleto }}
                          @if (estudiante.cuadernilloPdfPath?.includes('rezagados')) {
                            <span class="ml-1.5 inline-flex items-center px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase">Reprogramado</span>
                          }
                        </span>
                        <div class="text-center">
                          @if (estudiante.letraVariante) {
                            <span class="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-black text-[10px] bg-purple-100 text-purple-800 border border-purple-200">
                              Tipo {{ estudiante.letraVariante }}
                            </span>
                          } @else {
                            <span class="text-[10px] text-muted-foreground">—</span>
                          }
                        </div>
                        <div class="text-center">
                          @if (estudiante.esIndividual) {
                            @if (estudiante.cuadernilloPdfPath) {
                              <div class="inline-flex items-center gap-1">
                                <button
                                  (click)="descargarExamenEstudiante(estudiante)"
                                  class="px-2 py-1 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                                  title="Descargar examen asignado a este estudiante">
                                  <i class="pi pi-file-pdf"></i>
                                  <span>Examen</span>
                                </button>
                                <button
                                  (click)="imprimirCartillaEstudiante(estudiante)"
                                  [disabled]="generandoCartillas()"
                                  class="px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shadow-xs disabled:opacity-50"
                                  title="Descargar marca OMR solo de este estudiante">
                                  <i class="pi pi-id-card"></i>
                                  <span>Marca</span>
                                </button>
                              </div>
                            } @else {
                              <button
                                (click)="abrirModalGenerarExamen(estudiante)"
                                [disabled]="generandoExamenIndividual()"
                                class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                                title="Generar examen individual para este estudiante reprogramado">
                                <i class="pi pi-file-plus"></i>
                                <span>Generar</span>
                              </button>
                            }
                          } @else {
                            <span class="text-[10px] text-muted-foreground">—</span>
                          }
                        </div>
                        @if (estudiante.estadoCalificacion === 'ANULADO' || (estudiante.observacion && estudiante.observacion.includes('ANULADO'))) {
                          <span class="inline-flex items-center gap-1 font-mono font-black text-[10px] text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                            <i class="pi pi-ban text-[9px]"></i> ANULADO (0 / 0)
                          </span>
                        } @else {
                          <span class="text-[10px] text-muted-foreground truncate">{{ estudiante.observacion || '—' }}</span>
                        }
                      </div>
                    }
                    </div>
                  </div>

                  @if (mostrarSeleccionRezagados() && (estudiantesSeleccionadosRezagados().size > 0 || pdfRezagadosGeneradoPath())) {
                    <div class="rounded-2xl border border-amber-300 bg-amber-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div class="flex flex-wrap items-center gap-3">
                        <span class="font-black text-amber-950">
                          Reprogramados seleccionados: {{ estudiantesSeleccionadosRezagados().size }}
                        </span>
                        <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                          <span>Variantes nuevas:</span>
                          <input
                            type="number"
                            min="1"
                            max="20"
                            [ngModel]="rezagadosCantidadVariantes()"
                            (ngModelChange)="rezagadosCantidadVariantes.set($event || 1)"
                            class="w-14 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-black text-center" />
                        </label>
                        <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                          <span>Preguntas:</span>
                          <input
                            type="number"
                            min="1"
                            max="200"
                            [ngModel]="rezagadosCantidadPreguntas()"
                            (ngModelChange)="rezagadosCantidadPreguntas.set($event || 30)"
                            class="w-16 rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-black text-center" />
                        </label>
                      </div>
                      <div class="flex items-center gap-2">
                        @if (pdfRezagadosGeneradoPath()) {
                          <button
                            type="button"
                            (click)="descargarPdfRezagados()"
                            class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] inline-flex items-center gap-1.5 cursor-pointer">
                            <i class="pi pi-file-pdf text-xs"></i>
                            <span>Descargar PDF Reprogramados</span>
                          </button>
                        }
                        @if (estudiantesSeleccionadosRezagados().size > 0) {
                          <button
                            type="button"
                            (click)="limpiarSeleccionRezagados()"
                            [disabled]="generandoVariantesRezagados()"
                            class="px-2.5 py-1.5 rounded-xl border border-border bg-white text-muted-foreground font-bold text-[11px] cursor-pointer">
                            Limpiar
                          </button>
                          <button
                            type="button"
                            (click)="generarNuevasVariantesRezagados()"
                            [disabled]="generandoVariantesRezagados()"
                            class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                            <i [class]="generandoVariantesRezagados() ? 'pi pi-spin pi-spinner' : 'pi pi-bolt'" class="text-xs"></i>
                            <span>{{ generandoVariantesRezagados() ? 'Generando variantes...' : 'Generar Nuevas Variantes' }}</span>
                          </button>
                        }
                      </div>
                    </div>
                  }
                   <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                     @if (evaluacionCartillas.modalidad === 'PRESENCIAL_CARTILLA') {
                     <section class="rounded-2xl border border-teal-200 bg-teal-50/30 p-4">
                      <div class="flex items-start justify-between gap-3 mb-3">
                        <div class="flex items-center gap-2.5">
                          <div class="h-9 w-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center"><i class="pi pi-id-card"></i></div>
                          <div><h4 class="text-xs font-black text-foreground">Marcas OMR</h4><p class="text-[11px] text-muted-foreground">Una cartilla por estudiante.</p></div>
                        </div>
                        <span class="px-2 py-1 rounded-full text-[10px] font-black" [class.bg-emerald-100]="preparacion.estadoImpresion === 'IMPRESO'" [class.text-emerald-700]="preparacion.estadoImpresion === 'IMPRESO'" [class.bg-amber-100]="preparacion.estadoImpresion === 'PENDIENTE'" [class.text-amber-700]="preparacion.estadoImpresion === 'PENDIENTE'">{{ preparacion.estadoImpresion }}</span>
                      </div>
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button (click)="imprimirCartillas()" [disabled]="generandoCartillas() || generandoListaCartillas()" class="h-10 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi mr-1.5" [class.pi-spinner]="generandoCartillas()" [class.pi-spin]="generandoCartillas()" [class.pi-print]="!generandoCartillas()"></i>{{ generandoCartillas() ? 'Preparando...' : 'Imprimir marcas' }}</button>
                        @if (preparacion.estadoImpresion !== 'IMPRESO') {
                          <button (click)="confirmarImpresionCartillas()" [disabled]="generandoCartillas() || generandoListaCartillas()" class="h-10 rounded-xl border border-teal-300 bg-background text-teal-800 hover:bg-teal-100 text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-check mr-1.5"></i>Marcar impreso</button>
                        } @else {
                          <div class="h-10 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-black flex items-center justify-center"><i class="pi pi-check-circle mr-1.5"></i>Impresión confirmada</div>
                        }
                      </div>
                     </section>
                     }
                     <section class="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4">
                      <div class="flex items-start justify-between gap-3 mb-3">
                        <div class="flex items-center gap-2.5">
                          <div class="h-9 w-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center"><i class="pi pi-list"></i></div>
                          <div><h4 class="text-xs font-black text-foreground">Lista de estudiantes</h4><p class="text-[11px] text-muted-foreground">Incluye espacio para firma.</p></div>
                        </div>
                        <span class="px-2 py-1 rounded-full text-[10px] font-black" [class.bg-emerald-100]="preparacion.estadoImpresionLista === 'IMPRESO'" [class.text-emerald-700]="preparacion.estadoImpresionLista === 'IMPRESO'" [class.bg-amber-100]="preparacion.estadoImpresionLista === 'PENDIENTE'" [class.text-amber-700]="preparacion.estadoImpresionLista === 'PENDIENTE'">{{ preparacion.estadoImpresionLista }}</span>
                      </div>
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button (click)="imprimirListaEstudiantes()" [disabled]="generandoCartillas() || generandoListaCartillas()" class="h-10 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi mr-1.5" [class.pi-spinner]="generandoListaCartillas()" [class.pi-spin]="generandoListaCartillas()" [class.pi-list]="!generandoListaCartillas()"></i>{{ generandoListaCartillas() ? 'Preparando...' : 'Imprimir lista' }}</button>
                        @if (preparacion.estadoImpresionLista !== 'IMPRESO') {
                          <button (click)="confirmarImpresionLista()" [disabled]="generandoCartillas() || generandoListaCartillas()" class="h-10 rounded-xl border border-indigo-300 bg-background text-indigo-800 hover:bg-indigo-100 text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi pi-check mr-1.5"></i>Marcar impresa</button>
                        } @else {
                          <div class="h-10 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-black flex items-center justify-center"><i class="pi pi-check-circle mr-1.5"></i>Impresión confirmada</div>
                        }
                      </div>
                    </section>
                  </div>
                }
              }
            </div>
            <div class="p-4 border-t border-border flex justify-end shrink-0 bg-muted/20">
              <button (click)="cerrarGestionCartillas()" class="px-5 py-2.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-black text-foreground cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: GENERACIÓN DE EXAMEN INDIVIDUAL PARA REZAGADO -->
      @if (dialogGenerarExamenIndividual()) {
        <div class="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 bg-muted/30">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                  <i class="pi pi-file-plus text-lg"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Generar Examen Individual</h3>
                  <p class="text-xs text-muted-foreground">Estudiante rezagado por toma de grupos tardía</p>
                </div>
              </div>
              <button (click)="cerrarModalGenerarExamen()" [disabled]="generandoExamenIndividual()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <div class="p-5 space-y-4">
              @if (estudianteSeleccionadoParaExamen(); as est) {
                <div class="rounded-xl border border-border bg-muted/40 p-3.5 space-y-1.5">
                  <div class="flex justify-between items-center text-xs">
                    <span class="text-muted-foreground font-semibold">Estudiante:</span>
                    <strong class="text-foreground font-bold">{{ est.nombreCompleto }}</strong>
                  </div>
                  <div class="flex justify-between items-center text-xs">
                    <span class="text-muted-foreground font-semibold">Código:</span>
                    <span class="font-mono font-bold text-foreground">{{ est.codigoEstudiante }}</span>
                  </div>
                  <div class="flex justify-between items-center text-xs">
                    <span class="text-muted-foreground font-semibold">Materia / Grupo:</span>
                    <span class="text-foreground">{{ est.codigoMateria }} · Grupo {{ est.grupo }}</span>
                  </div>
                  <div class="flex justify-between items-center text-xs pt-1.5 border-t border-border/50">
                    <span class="text-muted-foreground font-semibold">Variante a asignar:</span>
                    <span class="font-bold text-xs px-2 py-0.5 rounded-md"
                      [class.bg-emerald-100]="esModoNuevaVariante()"
                      [class.text-emerald-800]="esModoNuevaVariante()"
                      [class.border]="esModoNuevaVariante()"
                      [class.border-emerald-300]="esModoNuevaVariante()"
                      [class.bg-purple-100]="!esModoNuevaVariante()"
                      [class.text-purple-800]="!esModoNuevaVariante()"
                      [class.border-purple-300]="!esModoNuevaVariante()">
                      Tipo {{ esModoNuevaVariante() ? siguienteVarianteNueva() : varianteSeleccionada() }} {{ esModoNuevaVariante() ? '(Nueva variante)' : '(Existente en lote)' }}
                    </span>
                  </div>
                </div>

                <div class="space-y-3">
                  <div>
                    <label class="block text-xs font-bold text-foreground">
                      Seleccione la variante a generar:
                    </label>
                    <p class="text-[11px] text-muted-foreground mt-0.5">
                      Puede asignar una de las variantes ya generadas o compilar una <strong>nueva variante</strong> con código de control exclusivo.
                    </p>
                  </div>

                  <!-- Variantes existentes en el lote -->
                  <div class="space-y-1.5">
                    <span class="text-[10px] uppercase font-black text-muted-foreground tracking-wide">
                      Variantes existentes en el lote
                    </span>
                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      @for (v of variantesDisponibles(); track v) {
                        <button
                          type="button"
                          (click)="seleccionarVarianteExistente(v)"
                          [class.border-purple-600]="!esModoNuevaVariante() && varianteSeleccionada() === v"
                          [class.bg-purple-50]="!esModoNuevaVariante() && varianteSeleccionada() === v"
                          [class.text-purple-900]="!esModoNuevaVariante() && varianteSeleccionada() === v"
                          [class.font-black]="!esModoNuevaVariante() && varianteSeleccionada() === v"
                          class="p-2.5 rounded-xl border border-border text-center text-xs font-bold hover:bg-muted/50 cursor-pointer transition-all flex flex-col items-center gap-1">
                          <span class="text-base font-black">Tipo {{ v }}</span>
                          @if (!esModoNuevaVariante() && varianteSeleccionada() === v) {
                            <span class="text-[10px] text-purple-700 font-semibold"><i class="pi pi-check text-[9px] mr-0.5"></i>Seleccionado</span>
                          } @else {
                            <span class="text-[10px] text-muted-foreground">Ya generada</span>
                          }
                        </button>
                      }
                    </div>
                  </div>

                  <!-- Opción: Generar Nueva Variante -->
                  <div class="pt-2 border-t border-border space-y-1.5">
                    <span class="text-[10px] uppercase font-black text-emerald-800 dark:text-emerald-400 tracking-wide flex items-center gap-1">
                      <i class="pi pi-sparkles text-[10px]"></i> Nueva variante
                    </span>
                    <button
                      type="button"
                      (click)="seleccionarNuevaVariante()"
                      [class.border-emerald-600]="esModoNuevaVariante()"
                      [class.bg-emerald-50]="esModoNuevaVariante()"
                      [class.text-emerald-950]="esModoNuevaVariante()"
                      [class.ring-2]="esModoNuevaVariante()"
                      class="w-full p-3 rounded-xl border border-dashed border-emerald-400 hover:bg-emerald-50/50 cursor-pointer transition-all flex items-center justify-between gap-3 text-left ring-emerald-500/20">
                      <div class="flex items-center gap-2.5">
                        <div class="h-9 w-9 rounded-lg bg-emerald-100 text-emerald-800 font-black text-sm flex items-center justify-center shrink-0">
                          {{ siguienteVarianteNueva() }}
                        </div>
                        <div>
                          <div class="text-xs font-black text-foreground flex items-center gap-1.5">
                            <span>Generar Tipo {{ siguienteVarianteNueva() }}</span>
                            <span class="px-1.5 py-0.2 rounded text-[9px] font-black bg-emerald-100 text-emerald-800">Nueva</span>
                          </div>
                          <p class="text-[11px] text-muted-foreground">Compila una variante nueva para evitar coincidencias con el grupo regular.</p>
                        </div>
                      </div>
                      <div class="shrink-0">
                        @if (esModoNuevaVariante()) {
                          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-black shadow-xs">
                            <i class="pi pi-check text-[10px]"></i> Seleccionada
                          </span>
                        } @else {
                          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-800 text-[11px] font-bold bg-white dark:bg-card">
                            <i class="pi pi-plus text-[9px]"></i> Elegir
                          </span>
                        }
                      </div>
                    </button>
                  </div>
                </div>
              }

              @if (generandoExamenIndividual()) {
                <div class="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs flex items-center gap-2.5 animate-pulse">
                  <i class="pi pi-spin pi-spinner text-base text-amber-600"></i>
                  <span>Compilando cuadernillo Typst oficial para el estudiante...</span>
                </div>
              }
            </div>

            <div class="p-4 border-t border-border flex justify-end gap-2 bg-muted/20">
              <button
                (click)="cerrarModalGenerarExamen()"
                [disabled]="generandoExamenIndividual()"
                class="px-4 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold text-foreground cursor-pointer disabled:opacity-50">
                Cancelar
              </button>
              <button
                (click)="confirmarGeneracionExamenIndividual()"
                [disabled]="generandoExamenIndividual() || (!esModoNuevaVariante() && !varianteSeleccionada())"
                class="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-2 shadow-xs transition-colors">
                <i class="pi" [class.pi-spin]="generandoExamenIndividual()" [class.pi-spinner]="generandoExamenIndividual()" [class.pi-file-pdf]="!generandoExamenIndividual()"></i>
                <span>{{ generandoExamenIndividual() ? 'Generando examen...' : ('Generar Cuadernillo Tipo ' + (esModoNuevaVariante() ? siguienteVarianteNueva() : varianteSeleccionada())) }}</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: CONFIGURACIÓN PERSISTIDA DE VARIANTES Y ASIGNACIONES -->
      @if (dialogPatronCalificado()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-5xl w-full max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-950 text-white p-5 flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center"><i class="pi pi-eye text-lg text-emerald-200"></i></div>
                <div>
                  <h3 class="text-sm font-black">Auditoría de variantes y origen</h3>
                  <p class="text-[11px] text-white/75">{{ evaluacionSeleccionadaPatron()?.codigo }} · {{ evaluacionSeleccionadaPatron()?.materia }} · documento independiente de la planilla para firma</p>
                </div>
              </div>
              <button (click)="cerrarPatronCalificado()" aria-label="Cerrar patrón oficial" class="h-8 w-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"><i class="pi pi-times"></i></button>
            </div>

            <div class="p-5 overflow-y-auto space-y-5">
              @if (cargandoPatronCalificado()) {
                <div class="py-14 text-center text-xs font-bold text-muted-foreground"><i class="pi pi-spinner pi-spin text-emerald-700 mr-2"></i>Consultando el patrón protegido...</div>
              } @else if (errorPatronCalificado()) {
                <div class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800 flex items-center gap-2"><i class="pi pi-exclamation-triangle"></i><span>{{ errorPatronCalificado() }}</span></div>
              } @else {
                @if (patronCalificado()) {
                  <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 flex items-start gap-3">
                    <i class="pi pi-lock text-emerald-700 mt-0.5"></i>
                    <div><strong>Patrón confirmado para la calificación.</strong><p class="mt-1 text-emerald-800/80">Las respuestas se muestran desde el contenido protegido de la evaluación. No se pueden editar desde esta vista.</p></div>
                  </div>

                  @for (variante of (patronCalificado()?.variantes || []); track variante.letra) {
                    <section class="rounded-xl border border-border overflow-hidden">
                      <div class="px-4 py-3 bg-muted/50 border-b border-border flex items-center justify-between gap-3">
                        <div><h4 class="text-xs font-black uppercase tracking-wide text-foreground">Variante {{ variante.letra }}</h4><span class="text-[10px] text-muted-foreground">Relación entre la pregunta presentada y su origen en el banco</span></div>
                        <span class="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1 text-[10px] font-black uppercase">{{ evaluacionSeleccionadaPatron()?.etapa }}</span>
                      </div>
                      <!-- Cartilla de claves oficiales de la variante -->
                      <div class="p-4 bg-card border-b border-border">
                        <div class="flex items-center justify-between gap-2 mb-2.5">
                          <h5 class="text-xs font-black uppercase text-indigo-950 flex items-center gap-1.5">
                            <i class="pi pi-check-square text-indigo-600"></i>
                            Patrón oficial de respuestas · Claves OMR ({{ variante.totalPreguntas || 30 }} preguntas)
                          </h5>
                          @if (variante.preguntasAnuladas?.length) {
                            <span class="text-[10px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                              <i class="pi pi-ban text-[9px]"></i> {{ variante.preguntasAnuladas?.length }} anulada(s) tachada(s)
                            </span>
                          }
                        </div>
                        <div class="grid grid-cols-5 sm:grid-cols-10 md:grid-cols-15 gap-1.5 text-center">
                          @for (pregunta of preguntasDeVariante(variante); track pregunta) {
                            @if (esPreguntaAnuladaEnVariante(variante, pregunta)) {
                              <div class="relative flex flex-col items-center justify-center p-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 shadow-2xs overflow-hidden" title="Pregunta {{ pregunta }} ANULADA (no computa en calificación)">
                                <span class="text-[9px] font-bold text-rose-500 line-through font-mono">{{ pregunta }}.</span>
                                <span class="text-xs font-black text-rose-700 line-through">{{ variante.respuestas ? (variante.respuestas[pregunta] || '—') : '—' }}</span>
                                <span class="text-[7px] font-black uppercase text-rose-600 tracking-tighter">ANULADA</span>
                                <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 bg-rose-600 rotate-[-15deg] rounded pointer-events-none"></div>
                              </div>
                            } @else {
                              <div class="flex flex-col items-center justify-center p-1 rounded-lg border border-slate-200 bg-slate-50/80 text-foreground shadow-2xs">
                                <span class="text-[9px] font-bold text-slate-500 font-mono">{{ pregunta }}.</span>
                                <span class="text-xs font-black text-indigo-700">{{ variante.respuestas ? (variante.respuestas[pregunta] || '—') : '—' }}</span>
                              </div>
                            }
                          }
                        </div>
                      </div>

                      @if (variante.estudiantes?.length) {
                        <div class="border-t border-border bg-amber-50/70 px-4 py-3">
                          <div class="text-[10px] font-black uppercase tracking-wide text-amber-900 mb-2">
                            Estudiantes asignados a la variante ({{ variante.estudiantes?.length }})
                          </div>
                          <div class="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                            @for (estudiante of variante.estudiantes; track estudiante.codigoEstudiante) {
                              <div class="text-[10px] text-amber-950">
                                <span class="font-mono font-black">{{ estudiante.codigoEstudiante }}</span>
                                <span class="mx-1 text-amber-700">·</span>
                                {{ estudiante.nombreCompleto }}
                              </div>
                            }
                          </div>
                        </div>
                      }
                      @if (variante.trazabilidad?.length) {
                        <details class="border-t border-border bg-slate-50/70">
                          <summary class="cursor-pointer px-4 py-3 text-[11px] font-black text-indigo-800">Ver trazabilidad de preguntas</summary>
                          <div class="overflow-x-auto px-4 pb-4">
                            <table class="w-full min-w-[620px] text-[10px]">
                              <thead><tr class="border-b border-indigo-100 text-left uppercase tracking-wide text-slate-500"><th class="px-2 py-2">N.º presentado</th><th class="px-2 py-2">N.º en banco</th><th class="px-2 py-2">Clave banco</th><th class="px-2 py-2">Clave variante</th><th class="px-2 py-2">Reactivo</th></tr></thead>
                              <tbody>
                                @for (traza of variante.trazabilidad; track traza.numeroPresentado) {
                                  <tr class="border-b border-slate-100 text-slate-700" [class.bg-rose-50]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)">
                                    <td class="px-2 py-1.5 font-mono font-black">
                                      <span [class.line-through]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)" [class.text-rose-700]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)">{{ traza.numeroPresentado }}</span>
                                      @if (traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)) {
                                        <span class="ml-1.5 px-1.5 py-0.2 rounded bg-rose-200 text-rose-800 text-[8px] font-black uppercase">ANULADA</span>
                                      }
                                    </td>
                                    <td class="px-2 py-1.5 font-mono" [class.line-through]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)" [class.text-rose-600]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)">{{ traza.numeroBanco || '—' }}</td>
                                    <td class="px-2 py-1.5 font-mono font-black" [class.line-through]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)" [class.text-rose-600]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)">{{ traza.respuestaCorrectaBanco || '—' }}</td>
                                    <td class="px-2 py-1.5 font-mono font-black" [class.line-through]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)" [class.text-rose-600]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)" [class.text-emerald-800]="!traza.anulada && !esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)">{{ traza.respuestaCorrectaVariante || '—' }}</td>
                                    <td class="px-2 py-1.5 font-mono" [class.line-through]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)" [class.text-rose-600]="traza.anulada || esPreguntaAnuladaEnVariante(variante, traza.numeroPresentado)">{{ traza.reactivoId || '—' }}</td>
                                  </tr>
                                }
                              </tbody>
                            </table>
                          </div>
                        </details>
                      } @else {
                        <div class="border-t border-amber-200 bg-amber-50 px-4 py-3 text-[10px] font-bold text-amber-800">Esta generación es histórica y no guardó la relación de origen. Las nuevas generaciones conservarán la trazabilidad automáticamente.</div>
                      }
                    </section>
                  }
                }
              }
            </div>

            <div class="p-4 border-t border-border flex items-center justify-end gap-2 shrink-0 bg-muted/20">
              <button (click)="cerrarPatronCalificado()" class="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: CONFIGURACIÓN PERSISTIDA DE VARIANTES Y ASIGNACIONES -->
      @if (dialogConfiguracionGeneracion()) {
        <div class="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-6xl w-full max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center"><i class="pi pi-sitemap text-lg"></i></div>
                <div>
                <h3 class="text-sm font-black text-foreground">Variantes y asignaciones</h3>
                  <p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaConfiguracion()?.codigo }} · {{ evaluacionSeleccionadaConfiguracion()?.materia }} · datos persistidos de la generación</p>
                </div>
              </div>
              <button (click)="cerrarConfiguracionGeneracion()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button>
            </div>

            <div class="p-5 overflow-y-auto space-y-5">
              @if (cargandoConfiguracionGeneracion()) {
                <div class="py-14 text-center text-xs font-bold text-muted-foreground"><i class="pi pi-spinner pi-spin text-primary mr-2"></i>Cargando configuración guardada...</div>
              } @else {
                @if (configuracionGeneracion(); as configuracion) {
                  <div class="grid grid-cols-2 gap-3 max-w-md">
                    <div class="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-center"><span class="block text-[10px] uppercase font-bold text-indigo-700">Variantes</span><strong class="text-xl text-indigo-950">{{ configuracion.variantes.length }}</strong></div>
                    <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-center"><span class="block text-[10px] uppercase font-bold text-emerald-700">Estudiantes asignados</span><strong class="text-xl text-emerald-950">{{ configuracion.mapeos.length }}</strong></div>
                  </div>

                  <section>
                    <h4 class="text-xs font-black uppercase tracking-wide text-foreground mb-2">Metadatos de variantes</h4>
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      @for (variante of configuracion.variantes; track variante.letra) {
                        <div class="rounded-xl border border-border overflow-hidden">
                          <div class="px-3 py-2 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
                            <span class="text-xs font-black text-indigo-900">VARIANTE {{ variante.letra }}</span>
                            <span class="text-[10px] font-mono text-indigo-700">Semilla: {{ variante.semilla }}</span>
                          </div>
                          <div class="p-3 text-xs text-muted-foreground">
                            {{ variante.totalPreguntas || 0 }} preguntas protegidas · patrón OMR reservado al proceso de calificación.
                          </div>
                        </div>
                      }
                    </div>
                  </section>

                  <section>
                    <h4 class="text-xs font-black uppercase tracking-wide text-foreground mb-2">Asignación confidencial estudiante–variante</h4>
                    <div class="border border-border rounded-xl overflow-hidden">
                      <div class="grid grid-cols-[55px_1fr_140px_1fr] gap-3 bg-muted/60 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-muted-foreground"><span>N°</span><span>Estudiante</span><span>Variante</span><span>Hash de control</span></div>
                      <div class="max-h-64 overflow-y-auto divide-y divide-border">
                        @for (mapeo of configuracion.mapeos; track mapeo.codigoEstudiante) {
                          <div class="grid grid-cols-[55px_1fr_140px_1fr] gap-3 px-3 py-2 items-center text-[11px]">
                            <span class="font-mono text-muted-foreground">{{ $index + 1 }}</span>
                            <span class="truncate"><strong>{{ mapeo.codigoEstudiante }}</strong><span class="text-muted-foreground ml-2">{{ nombreMapeo(mapeo) }}</span></span>
                            <span class="font-black text-indigo-700">TIPO {{ mapeo.letraVariante }}</span>
                            <span class="font-mono text-[10px] text-muted-foreground truncate" [title]="mapeo.hashControl">{{ mapeo.hashControl || '—' }}</span>
                          </div>
                        }
                      </div>
                    </div>
                  </section>
                } @else {
                  <div class="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-5 text-xs text-amber-900">No existe una configuración de variantes persistida para esta evaluación.</div>
                }
              }
            </div>

            <div class="p-4 border-t border-border flex justify-end shrink-0">
              <button (click)="cerrarConfiguracionGeneracion()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: CALIFICACIÓN OMR PARA PASAR A CALIFICADO -->
      @if (dialogCalificacionOmr()) {
        <div class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-7xl w-full max-h-[94vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="bg-gradient-to-r from-purple-950 via-indigo-900 to-slate-950 text-white p-5 flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center"><i class="pi pi-check-square text-lg text-purple-200"></i></div>
                <div>
                  <h3 class="text-sm font-black">{{ (evaluacionSeleccionadaOmr()?.etapa === 'Calificado' || evaluacionSeleccionadaOmr()?.etapa === 'Confirmado') ? 'Re-escaneo OMR · Actualizar cartillas y notas' : 'Calificación OMR · pasar a Calificado' }}</h3>
                  <p class="text-[11px] text-white/70">{{ (evaluacionSeleccionadaOmr()?.etapa === 'Calificado' || evaluacionSeleccionadaOmr()?.etapa === 'Confirmado') ? (evaluacionSeleccionadaOmr()?.codigo + ' · ' + evaluacionSeleccionadaOmr()?.grupo + ' · Cargue un nuevo PDF de escaneado para re-procesar cartillas y actualizar calificaciones.') : (evaluacionSeleccionadaOmr()?.codigo + ' · ' + evaluacionSeleccionadaOmr()?.grupo + ' · el patrón se toma de la asignación interna.') }}</p>
                </div>
              </div>
              <button (click)="cerrarCalificacionOmr()" aria-label="Cerrar calificación OMR" title="Cerrar" class="h-8 w-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"><i class="pi pi-times"></i></button>
            </div>

            <div class="p-5 overflow-y-auto space-y-4">
              <input #archivoOmrInput type="file" accept=".pdf,image/png,image/jpeg" class="hidden" (change)="seleccionarArchivoOmr($event)" />
              <div class="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div class="text-xs text-indigo-950">
                  <div class="font-black">Escaneado de cartillas</div>
                  <div class="text-[11px] mt-1">Se revisará cada página: código del estudiante, grilla y respuestas. Los códigos se cotejan exclusivamente con la nómina y su patrón de variante.</div>
                  <label class="block mt-3 max-w-xs">
                    <span class="block text-[10px] uppercase tracking-wide font-black text-indigo-900">Impresora utilizada (opcional)</span>
                    <input type="text" [ngModel]="impresoraCalificacionOmr()" (ngModelChange)="impresoraCalificacionOmr.set($event)" placeholder="Ej. HP-Laser-01" class="mt-1 w-full bg-white border border-indigo-200 rounded-lg px-3 py-2 text-xs font-bold text-indigo-950" />
                  </label>
                  <label class="mt-2.5 flex items-center gap-2 text-xs font-bold text-indigo-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      [ngModel]="permitirCantidadDiferenteOmr()"
                      (ngModelChange)="permitirCantidadDiferenteOmr.set($event)"
                      class="w-3.5 h-3.5 text-indigo-600 rounded border-indigo-300 cursor-pointer" />
                    <span>Permitir calificar cantidad diferente al grupo (parcial / 2da instancia)</span>
                  </label>
                  <label class="mt-2 flex items-center gap-2 text-xs font-bold text-rose-900 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      [ngModel]="reemplazarCalificacionesPreviasOmr()"
                      (ngModelChange)="reemplazarCalificacionesPreviasOmr.set($event)"
                      class="w-3.5 h-3.5 text-rose-600 rounded border-rose-300 cursor-pointer" />
                    <span>Reemplazar calificaciones OMR previas del grupo (limpiar lecturas anteriores no enviadas al SEA)</span>
                  </label>
                  @if (reemplazarCalificacionesPreviasOmr()) {
                    <div class="mt-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-900">
                      <i class="pi pi-exclamation-triangle mr-1"></i>Se eliminarán las notas OMR anteriores pendientes de SEA de este grupo y quedarán únicamente las del PDF seleccionado. No activar cuando se desea sumar rezagados a un grupo ya calificado.
                    </div>
                  }
                  @if (archivoOmrSeleccionado()) {
                    <div class="font-mono font-bold text-indigo-700 mt-2"><i class="pi pi-file mr-1"></i>{{ archivoOmrSeleccionado()?.name }}</div>
                  }
                </div>
                <div class="flex flex-col items-end gap-2 shrink-0">
                  <div class="flex items-center gap-2">
                    <button (click)="archivoOmrInput.click()" [disabled]="procesandoCalificacionOmr()" class="px-3 py-2 rounded-xl border border-indigo-300 bg-white text-indigo-800 text-xs font-black cursor-pointer hover:bg-indigo-100 disabled:opacity-50"><i class="pi pi-folder-open mr-1.5"></i>{{ archivoOmrSeleccionado() ? 'Cambiar escaneado' : 'Seleccionar PDF' }}</button>
                    <button (click)="ejecutarCalificacionOmr()" [disabled]="procesandoCalificacionOmr() || !archivoOmrSeleccionado()" class="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi" [class.pi-spin]="procesandoCalificacionOmr()" [class.pi-spinner]="procesandoCalificacionOmr()" [class.pi-bolt]="!procesandoCalificacionOmr()"></i> {{ procesandoCalificacionOmr() ? ('Procesando (' + porcentajeProgresoOmr() + '%)') : 'Ejecutar OMR' }}</button>
                  </div>
                  @if (puedeGestionarPatronYAnulaciones()) {
                    <button type="button" (click)="abrirGestionPatronesYAnulacionesModal()" class="w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors" title="Visualizar patrones docentes por variante, cambiar incisos de respuesta y anular preguntas">
                      <i class="pi pi-sliders-h"></i>
                      <span>Ver Patrón del Docente y Anulaciones</span>
                      @if (anulacionesOmr().length > 0) {
                        <span class="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none" title="Preguntas anuladas">
                          {{ anulacionesOmr().length }}
                        </span>
                      }
                    </button>
                  }
                </div>
              </div>

              @if (mensajeCalificacionOmr()) {
                <div class="rounded-xl border px-3 py-2.5 text-xs font-bold" [class.border-amber-300]="!errorCalificacionOmr()" [class.bg-amber-50]="!errorCalificacionOmr()" [class.text-amber-900]="!errorCalificacionOmr()" [class.border-rose-300]="errorCalificacionOmr()" [class.bg-rose-50]="errorCalificacionOmr()" [class.text-rose-900]="errorCalificacionOmr()"><i class="pi mr-1.5" [class.pi-info-circle]="!errorCalificacionOmr()" [class.pi-exclamation-triangle]="errorCalificacionOmr()"></i>{{ mensajeCalificacionOmr() }}</div>
              }

              @if (procesandoCalificacionOmr()) {
                <div class="relative overflow-hidden rounded-2xl border border-purple-200/80 bg-gradient-to-br from-purple-50/70 via-white to-indigo-50/50 p-6 shadow-sm">
                  <!-- Laser Scan line effect -->
                  <div class="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-purple-500 to-transparent animate-pulse"></div>

                  <div class="flex flex-col md:flex-row items-center gap-6">
                    <!-- Scanner Icon with glow halo -->
                    <div class="relative flex items-center justify-center shrink-0">
                      <div class="w-16 h-16 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-purple-500/30 relative">
                        <i class="pi pi-spin pi-spinner text-3xl"></i>
                        <span class="absolute -top-1 -right-1 flex h-4 w-4">
                          <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75"></span>
                          <span class="relative inline-flex rounded-full h-4 w-4 bg-purple-500"></span>
                        </span>
                      </div>
                    </div>

                    <!-- Progress Info & Bar -->
                    <div class="flex-1 w-full space-y-3">
                      <div class="flex items-center justify-between gap-4">
                        <div>
                          <div class="flex items-center gap-2">
                            <span class="text-xs font-black uppercase tracking-wider text-purple-700 bg-purple-100/80 px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
                              <span class="w-2 h-2 rounded-full bg-purple-600 animate-ping"></span>
                              Motor OMR en ejecución
                            </span>
                            <span class="text-xs text-muted-foreground font-medium">
                              <i class="pi pi-clock mr-1"></i>{{ formatearTiempoOmr(tiempoTranscurridoOmr()) }}
                            </span>
                          </div>
                          <h4 class="text-sm font-black text-foreground mt-1.5">{{ pasoActualProgresoOmr() }}</h4>
                        </div>
                        <div class="text-right shrink-0">
                          <span class="text-3xl font-black font-mono tracking-tight text-purple-800">{{ porcentajeProgresoOmr() }}%</span>
                        </div>
                      </div>

                      <!-- Main Progress Bar -->
                      <div class="w-full bg-purple-100/70 rounded-full h-3.5 p-0.5 border border-purple-200 overflow-hidden shadow-inner">
                        <div class="h-full rounded-full bg-gradient-to-r from-purple-600 via-indigo-600 to-violet-500 transition-all duration-300 ease-out relative overflow-hidden flex items-center justify-end pr-1" [style.width.%]="porcentajeProgresoOmr()">
                          <div class="absolute inset-0 bg-white/25 animate-[pulse_1.5s_infinite]"></div>
                        </div>
                      </div>

                      <!-- Secondary Subtitle Stats -->
                      <div class="flex items-center justify-between text-[11px] text-muted-foreground font-medium">
                        <span>Páginas estimadas: <strong class="text-foreground">{{ previewPaginasOmr().length || evaluacionSeleccionadaOmr()?.estudiantesInscritosCount || evaluacionSeleccionadaOmr()?.mapeoEstudiantes?.length || 'Lote completo' }}</strong></span>
                        <span class="text-purple-600 font-semibold flex items-center gap-1">
                          <i class="pi pi-bolt text-[10px]"></i> No cierre esta ventana mientras finaliza la lectura
                        </span>
                      </div>
                    </div>
                  </div>

                  <!-- 4-Stage Progress Pipeline Checklist -->
                  <div class="mt-6 pt-5 border-t border-purple-100/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    <!-- Step 1 -->
                    <div class="flex items-center gap-2 p-2 rounded-xl transition-colors" [class.bg-purple-100]="pasoProgresoOmrActivo(1)" [class.bg-emerald-50]="pasoProgresoOmrCompletado(1)">
                      @if (pasoProgresoOmrCompletado(1)) {
                        <i class="pi pi-check-circle text-emerald-600 text-sm"></i>
                        <span class="font-bold text-emerald-900">1. Lote preparado</span>
                      } @else {
                        <i class="pi pi-spin pi-spinner text-purple-600 text-sm"></i>
                        <span class="font-bold text-purple-900">1. Carga de escaneado</span>
                      }
                    </div>

                    <!-- Step 2 -->
                    <div class="flex items-center gap-2 p-2 rounded-xl transition-colors" [class.bg-purple-100]="pasoProgresoOmrActivo(2)" [class.bg-emerald-50]="pasoProgresoOmrCompletado(2)" [class.opacity-60]="!pasoProgresoOmrActivo(2) && !pasoProgresoOmrCompletado(2)">
                      @if (pasoProgresoOmrCompletado(2)) {
                        <i class="pi pi-check-circle text-emerald-600 text-sm"></i>
                        <span class="font-bold text-emerald-900">2. Códigos y variantes</span>
                      } @else if (pasoProgresoOmrActivo(2)) {
                        <i class="pi pi-spin pi-spinner text-purple-600 text-sm"></i>
                        <span class="font-bold text-purple-900">2. Leyendo códigos</span>
                      } @else {
                        <i class="pi pi-circle text-muted-foreground text-xs"></i>
                        <span class="text-muted-foreground">2. Códigos y variantes</span>
                      }
                    </div>

                    <!-- Step 3 -->
                    <div class="flex items-center gap-2 p-2 rounded-xl transition-colors" [class.bg-purple-100]="pasoProgresoOmrActivo(3)" [class.bg-emerald-50]="pasoProgresoOmrCompletado(3)" [class.opacity-60]="!pasoProgresoOmrActivo(3) && !pasoProgresoOmrCompletado(3)">
                      @if (pasoProgresoOmrCompletado(3)) {
                        <i class="pi pi-check-circle text-emerald-600 text-sm"></i>
                        <span class="font-bold text-emerald-900">3. Grilla y alvéolos</span>
                      } @else if (pasoProgresoOmrActivo(3)) {
                        <i class="pi pi-spin pi-spinner text-purple-600 text-sm"></i>
                        <span class="font-bold text-purple-900">3. Analizando alvéolos</span>
                      } @else {
                        <i class="pi pi-circle text-muted-foreground text-xs"></i>
                        <span class="text-muted-foreground">3. Grilla y alvéolos</span>
                      }
                    </div>

                    <!-- Step 4 -->
                    <div class="flex items-center gap-2 p-2 rounded-xl transition-colors" [class.bg-purple-100]="pasoProgresoOmrActivo(4)" [class.bg-emerald-50]="pasoProgresoOmrCompletado(4)" [class.opacity-60]="!pasoProgresoOmrActivo(4) && !pasoProgresoOmrCompletado(4)">
                      @if (pasoProgresoOmrCompletado(4)) {
                        <i class="pi pi-check-circle text-emerald-600 text-sm"></i>
                        <span class="font-bold text-emerald-900">4. Resultados listos</span>
                      } @else if (pasoProgresoOmrActivo(4)) {
                        <i class="pi pi-spin pi-spinner text-purple-600 text-sm"></i>
                        <span class="font-bold text-purple-900">4. Consolidando reporte</span>
                      } @else {
                        <i class="pi pi-circle text-muted-foreground text-xs"></i>
                        <span class="text-muted-foreground">4. Validación y notas</span>
                      }
                    </div>
                  </div>

                </div>
              } @else {
                @if (resultadoCalificacionOmr(); as resultado) {
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <div class="text-xs font-black text-foreground">Inspección del lote · {{ resultado.totalPaginas || resultado.resultados?.length || 0 }} páginas</div>
                    @if (resumenVariantesLote().length > 0) {
                      <div class="flex items-center gap-1.5 flex-wrap ml-1">
                        <span class="text-[10px] font-bold text-muted-foreground">Variantes:</span>
                        <button type="button"
                                (click)="filtroVarianteOmr.set('TODAS')"
                                class="px-2 py-0.5 rounded-full text-[10px] font-black cursor-pointer transition-colors border"
                                [class.bg-purple-700]="filtroVarianteOmr() === 'TODAS'"
                                [class.text-white]="filtroVarianteOmr() === 'TODAS'"
                                [class.border-purple-700]="filtroVarianteOmr() === 'TODAS'"
                                [class.bg-card]="filtroVarianteOmr() !== 'TODAS'"
                                [class.text-foreground]="filtroVarianteOmr() !== 'TODAS'"
                                [class.border-border]="filtroVarianteOmr() !== 'TODAS'">
                          Todas ({{ resultado.resultados?.length || 0 }})
                        </button>
                        @for (itemVar of resumenVariantesLote(); track itemVar.variante) {
                          <button type="button"
                                  (click)="filtroVarianteOmr.set(itemVar.variante)"
                                  class="px-2 py-0.5 rounded-full text-[10px] font-black cursor-pointer transition-colors border flex items-center gap-1"
                                  [class.bg-indigo-600]="filtroVarianteOmr() === itemVar.variante"
                                  [class.text-white]="filtroVarianteOmr() === itemVar.variante"
                                  [class.border-indigo-600]="filtroVarianteOmr() === itemVar.variante"
                                  [class.bg-indigo-50]="filtroVarianteOmr() !== itemVar.variante"
                                  [class.text-indigo-900]="filtroVarianteOmr() !== itemVar.variante"
                                  [class.border-indigo-200]="filtroVarianteOmr() !== itemVar.variante">
                            <span>Var {{ itemVar.variante }}</span>
                            <span class="px-1 rounded-full text-[9px]" [class.bg-indigo-800]="filtroVarianteOmr() === itemVar.variante" [class.bg-indigo-200]="filtroVarianteOmr() !== itemVar.variante">{{ itemVar.conteo }}</span>
                          </button>
                        }
                      </div>
                    }
                  </div>
                  <div class="flex items-center gap-2">
                    @if (puedeGestionarPatronYAnulaciones()) {
                      <button type="button" (click)="abrirGestionPatronesYAnulacionesModal()" class="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-black cursor-pointer flex items-center gap-1.5 transition-colors" title="Gestionar variantes, claves y excepciones">
                        <i class="pi pi-sliders-h text-indigo-600"></i>
                        <span>Patrón y Anulaciones</span>
                        @if (anulacionesOmr().length > 0) {
                          <span class="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                            {{ anulacionesOmr().length }}
                          </span>
                        }
                      </button>
                      <button type="button" (click)="recalibrarLoteCompletoConPatronActual(true)" [disabled]="recalibrandoLoteMemoria()" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer flex items-center gap-1.5 shadow-2xs transition-colors disabled:opacity-50" title="Recalcular notas del lote en memoria según el patrón y anulaciones vigentes">
                        <i class="pi" [class.pi-spin]="recalibrandoLoteMemoria()" [class.pi-spinner]="recalibrandoLoteMemoria()" [class.pi-bolt]="!recalibrandoLoteMemoria()"></i>
                        <span>Recalibrar notas</span>
                      </button>
                    }
                    <span class="text-[10px] font-black px-2.5 py-1 rounded-full" [class.bg-emerald-100]="todasPaginasCalificadas(resultado)" [class.text-emerald-800]="todasPaginasCalificadas(resultado)" [class.bg-amber-100]="!todasPaginasCalificadas(resultado)" [class.text-amber-900]="!todasPaginasCalificadas(resultado)">{{ todasPaginasCalificadas(resultado) ? 'LISTO PARA CALIFICAR' : 'REQUIERE REVISIÓN MANUAL' }}</span>
                  </div>
                </div>
                <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2.5 text-[11px] text-indigo-950">
                  <i class="pi pi-eye mr-1.5"></i>
                  Verifique cada número de pregunta comparando la respuesta del estudiante con el patrón oficial de su variante. @if (puedeAjustarIncisosOmr()) { El responsable o personal de evaluaciones puede ajustar manualmente el inciso cuando exista una no coincidencia. } @else { Las respuestas son informativas y no se pueden modificar con este perfil. }
                </div>
                <div class="border border-border rounded-xl overflow-hidden divide-y divide-border">
                  @for (lectura of lecturasOmrFiltradas(); track lectura.pagina) {
                    <div class="p-3 space-y-2">
                      <div class="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-3 py-2 rounded-lg">
                        <div class="flex items-center gap-2 text-xs font-black flex-wrap">
                          <span class="bg-muted rounded-lg px-2.5 py-1 text-foreground font-mono">Página {{ lectura.pagina }}</span>
                          <span [class.text-emerald-700]="lectura.estado === 'CALIFICADO'" [class.text-amber-700]="lectura.estado !== 'CALIFICADO'" class="flex items-center gap-1 font-extrabold">
                            <i class="pi" [class.pi-check-circle]="lectura.estado === 'CALIFICADO'" [class.pi-exclamation-triangle]="lectura.estado !== 'CALIFICADO'"></i>
                            {{ lectura.estado === 'CALIFICADO' ? 'Código y patrón validados' : 'Código no reconocido' }}
                          </span>
                          @if (obtenerVarianteEstudiante(lectura); as varEst) {
                            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-300 font-black text-[11px] shadow-2xs">
                              <i class="pi pi-bookmark text-[9px] text-indigo-700"></i>
                              <span>Variante <strong>{{ varEst }}</strong></span>
                            </span>
                          } @else if (lectura.codigoEstudiante) {
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]">
                              <i class="pi pi-question-circle text-[9px]"></i>
                              <span>Variante por validar</span>
                            </span>
                          }
                        </div>
                        <div class="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                          <span>Marcajes: <strong class="text-foreground">{{ cantidadRespuestasLeidas(lectura) }}</strong>/{{ lectura.totalReactivos || 30 }}</span>
                          <span class="px-2 py-0.5 rounded border font-bold" [class.border-emerald-300]="!!lectura.grilla" [class.bg-emerald-50]="!!lectura.grilla" [class.text-emerald-800]="!!lectura.grilla" [class.border-amber-300]="!lectura.grilla" [class.bg-amber-50]="!lectura.grilla" [class.text-amber-800]="!lectura.grilla">
                            {{ lectura.grilla ? 'Grilla detectada' : 'Grilla no detectada' }}
                          </span>
                        </div>
                      </div>

                      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <!-- Lado izquierdo: Cartilla escaneada -->
                        <div class="lg:col-span-5 rounded-xl border border-sky-200 bg-slate-950/95 p-3">
                          <div class="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                            <span class="text-[10px] font-black uppercase text-white/90 flex items-center gap-1.5">
                              <i class="pi pi-image mr-1.5 text-sky-300"></i>Cartilla escaneada · página {{ lectura.pagina }}
                            </span>
                            <div class="flex items-center gap-1.5">
                              @if (obtenerVarianteEstudiante(lectura); as varEst) {
                                <span class="text-[10px] font-black uppercase bg-indigo-500/30 text-indigo-200 border border-indigo-400/50 px-2 py-0.5 rounded font-mono">
                                  Var. {{ varEst }}
                                </span>
                              }
                              <span class="text-[10px] font-mono text-white/60">Pág. {{ lectura.pagina }}</span>
                            </div>
                          </div>
                          @if (previewPaginaOmr(lectura.pagina)) {
                            <div class="flex justify-center overflow-auto max-h-[46rem] bg-slate-900/50 rounded-lg p-1">
                              <img [src]="previewPaginaOmr(lectura.pagina)" [alt]="'Cartilla escaneada página ' + lectura.pagina" class="max-w-full h-auto object-contain rounded-md shadow-lg" />
                            </div>
                            <div class="text-center text-[10px] text-white/70 mt-2 font-medium">Cartilla física escaneada · página {{ lectura.pagina }}</div>
                          } @else if (cargandoPreviewOmr()) {
                            <div class="py-16 text-center text-xs text-white/80"><i class="pi pi-spin pi-spinner text-2xl text-sky-300"></i><p class="mt-2 font-bold">Cargando previsualización del escaneado...</p></div>
                          } @else {
                            <div class="py-16 text-center text-xs text-white/70"><i class="pi pi-image text-2xl text-sky-300"></i><p class="mt-2">Sin imagen de escaneado disponible.</p></div>
                          }
                        </div>

                        <!-- Lado derecho: Datos de estudiante + Respuestas y patrones -->
                        <div class="lg:col-span-7 space-y-2 min-w-0">
                          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px]">
                            <div class="rounded-lg bg-muted/50 p-2">
                              <label class="block text-muted-foreground uppercase font-bold">Código del estudiante</label>
                              <input [value]="codigoOmr(lectura)" (input)="editarCodigoOmr(lectura, $any($event.target).value)" inputmode="numeric" maxlength="30" class="mt-1 w-full rounded-md border border-indigo-200 bg-white px-2 py-1 font-mono text-xs font-black text-foreground outline-none focus:border-indigo-500" placeholder="Ingrese código manualmente" />
                              <div class="flex gap-1.5 mt-2">
                                <button (click)="recalibrarPaginaOmr(lectura)" [disabled]="!codigoOmr(lectura) || recalibrandoOmr()[lectura.pagina]" class="flex-1 rounded-md bg-indigo-700 px-2 py-1.5 text-[10px] font-black text-white cursor-pointer hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed">
                                  <i class="pi mr-1" [class.pi-spin]="recalibrandoOmr()[lectura.pagina]" [class.pi-spinner]="recalibrandoOmr()[lectura.pagina]" [class.pi-refresh]="!recalibrandoOmr()[lectura.pagina]"></i>{{ recalibrandoOmr()[lectura.pagina] ? 'Validando...' : 'Validar y recalibrar' }}
                                </button>
                                @if (puedeAnularExamenEstudiante() && lectura.codigoEstudiante) {
                                  <button type="button" (click)="abrirAnulacionExamenEstudiante({ codigo: lectura.codigoEstudiante, nombre: lectura.estudianteNombre || undefined, anulado: lectura.estadoCalificacion === 'ANULADO', pagina: lectura.pagina })" class="rounded-md border px-2 py-1.5 text-[10px] font-black cursor-pointer transition-colors" [class.border-rose-300]="lectura.estadoCalificacion !== 'ANULADO'" [class.bg-rose-50]="lectura.estadoCalificacion !== 'ANULADO'" [class.text-rose-700]="lectura.estadoCalificacion !== 'ANULADO'" [class.hover:bg-rose-100]="lectura.estadoCalificacion !== 'ANULADO'" [class.border-slate-300]="lectura.estadoCalificacion === 'ANULADO'" [class.bg-slate-100]="lectura.estadoCalificacion === 'ANULADO'" [class.text-slate-700]="lectura.estadoCalificacion === 'ANULADO'" [class.hover:bg-slate-200]="lectura.estadoCalificacion === 'ANULADO'" [title]="lectura.estadoCalificacion === 'ANULADO' ? 'Restaurar examen' : 'Anular examen'">
                                    <i class="pi" [class.pi-ban]="lectura.estadoCalificacion !== 'ANULADO'" [class.pi-replay]="lectura.estadoCalificacion === 'ANULADO'"></i> {{ lectura.estadoCalificacion === 'ANULADO' ? 'Restaurar' : 'Anular' }}
                                  </button>
                                }
                              </div>
                            </div>
                            <div class="rounded-lg bg-muted/50 p-2 flex flex-col justify-between">
                              <div>
                                <div class="flex items-center justify-between gap-1">
                                  <span class="block text-muted-foreground uppercase font-bold text-[9px]">Estudiante / Estado</span>
                                  @if (obtenerVarianteEstudiante(lectura); as varEst) {
                                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-700 text-white font-mono font-black text-[10px] tracking-wide shadow-2xs" title="Variante oficial asignada al estudiante en la nómina">
                                      <i class="pi pi-bookmark text-[8px]"></i> VAR. {{ varEst }}
                                    </span>
                                  }
                                </div>
                                <div class="mt-1 font-extrabold text-foreground text-xs truncate" [title]="lectura.estudianteNombre || 'No identificado'">
                                  {{ lectura.estudianteNombre || 'Estudiante no identificado' }}
                                </div>
                              </div>
                              <div class="mt-2 flex items-center justify-between gap-2 flex-wrap">
                                <span class="inline-flex items-center gap-1 font-bold text-[10px]" [class.text-emerald-700]="lectura.codigoValidado" [class.text-amber-700]="!lectura.codigoValidado">
                                  <i class="pi" [class.pi-check-circle]="lectura.codigoValidado" [class.pi-exclamation-triangle]="!lectura.codigoValidado"></i>
                                  {{ lectura.codigoValidado ? 'Detectado / validado' : 'Pendiente de validar' }}
                                </span>
                                @if (obtenerVarianteEstudiante(lectura); as varEst) {
                                  <span class="text-[10px] font-bold text-indigo-800 bg-indigo-100/80 border border-indigo-200 px-1.5 py-0.5 rounded flex items-center gap-1" title="Patrón de respuestas contra el que se califica">
                                    <i class="pi pi-check text-[8px] text-indigo-600"></i> Patrón: Tipo {{ varEst }}
                                  </span>
                                }
                              </div>
                            </div>
                            <div class="rounded-lg bg-muted/50 p-2 flex flex-col justify-between">
                              <span class="block text-muted-foreground uppercase font-bold">Aciertos / Nota</span>
                              <div class="mt-1">
                                @if (lectura.estadoCalificacion === 'ANULADO') {
                                  <span class="inline-block px-2 py-1 rounded bg-rose-600 text-white font-black text-[10px] uppercase tracking-wider">ANULADO ({{ evaluacionSeleccionadaOmr()?.tipo === '2da Instancia' ? '0/100' : '0/60' }})</span>
                                } @else {
                                  @if (evaluacionSeleccionadaOmr()?.tipo === '2da Instancia') {
                                    <div class="text-base font-black text-emerald-700">
                                      {{ lectura.notaSobre100 ?? 0 }}<span class="text-xs text-muted-foreground font-bold">/100</span>
                                    </div>
                                  } @else {
                                    <div class="text-base font-black text-emerald-700">
                                      {{ lectura.notaSobre60 ?? 0 }}<span class="text-xs text-muted-foreground font-bold">/60</span>
                                    </div>
                                  }
                                  <span class="text-[10px] font-bold text-muted-foreground">
                                    {{ lectura.aciertos ?? 0 }} correctas de {{ lectura.totalReactivos || 30 }}
                                  </span>
                                }
                              </div>
                            </div>
                          </div>

                          <div class="rounded-lg border border-border bg-card p-2.5">
                            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                              <div class="flex items-center gap-1.5 flex-wrap">
                                <button type="button"
                                        (click)="cambiarTabRespuestas(lectura.pagina, '1-40')"
                                        class="px-3 py-1 rounded-lg text-xs font-black cursor-pointer transition-colors"
                                        [class.bg-indigo-600]="tabActualRespuestas(lectura.pagina) === '1-40'"
                                        [class.text-white]="tabActualRespuestas(lectura.pagina) === '1-40'"
                                        [class.bg-muted]="tabActualRespuestas(lectura.pagina) !== '1-40'"
                                        [class.text-muted-foreground]="tabActualRespuestas(lectura.pagina) !== '1-40'">
                                  Preguntas 1 al 40
                                </button>
                                <button type="button"
                                        (click)="cambiarTabRespuestas(lectura.pagina, '41-60')"
                                        class="px-3 py-1 rounded-lg text-xs font-black cursor-pointer transition-colors"
                                        [class.bg-indigo-600]="tabActualRespuestas(lectura.pagina) === '41-60'"
                                        [class.text-white]="tabActualRespuestas(lectura.pagina) === '41-60'"
                                        [class.bg-muted]="tabActualRespuestas(lectura.pagina) !== '41-60'"
                                        [class.text-muted-foreground]="tabActualRespuestas(lectura.pagina) !== '41-60'">
                                  Preguntas 41 al 60
                                  @if (preguntasColumna3(lectura).length > 0) {
                                    <span class="ml-1 px-1.5 py-0.5 rounded-full text-[9px] bg-indigo-200 text-indigo-900 font-extrabold">{{ preguntasColumna3(lectura).length }}</span>
                                  }
                                </button>
                                @if (obtenerVarianteEstudiante(lectura); as varEst) {
                                  <span class="ml-1 px-2.5 py-0.5 rounded-md text-[10px] font-black bg-indigo-50 border border-indigo-200 text-indigo-950 flex items-center gap-1">
                                    <i class="pi pi-check-circle text-indigo-600 text-[9px]"></i>
                                    <span>Patrón evaluado: <strong>Variante {{ varEst }}</strong></span>
                                  </span>
                                }
                              </div>
                              <span class="text-[10px] text-muted-foreground hidden sm:inline">— blanco · AB doble marca · clic en Patrón para corregir error docente</span>
                            </div>

                            @if (tabActualRespuestas(lectura.pagina) === '1-40') {
                              <div class="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                                <div class="space-y-1 rounded-lg border border-border/60 bg-muted/10 p-2">
                                  <div class="text-[10px] font-black uppercase text-indigo-900 px-1 pb-1 border-b border-border/50 flex items-center justify-between">
                                    <span>Columna 1 (1 al 20)</span>
                                    <span class="font-mono text-muted-foreground text-[9px]">{{ preguntasColumna1(lectura).length }} reactivos</span>
                                  </div>
                                  <div class="space-y-1 mt-1">
                                    @for (pregunta of preguntasColumna1(lectura); track pregunta) {
                                      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-xs transition-colors hover:bg-muted/40" [class.border-purple-300]="preguntaAnuladaOmr(lectura, pregunta)" [class.bg-purple-50]="preguntaAnuladaOmr(lectura, pregunta)">
                                        <div class="flex items-center gap-1.5 shrink-0"><span class="w-5 h-5 rounded bg-muted flex items-center justify-center font-mono font-black text-[10px] text-muted-foreground">{{ pregunta }}</span></div>
                                        <div class="flex items-center gap-1 min-w-0"><span class="text-[10px] font-extrabold text-muted-foreground">Est:</span>@if (puedeAjustarIncisosOmr()) { <select [value]="respuestaOmr(lectura, pregunta)" (change)="editarRespuestaOmr(lectura, pregunta, $any($event.target).value)" class="w-10 h-6 text-center font-mono font-black text-xs rounded border border-indigo-200 bg-white text-indigo-900 cursor-pointer shadow-2xs outline-none focus:ring-1 focus:ring-indigo-500" title="Ajustar respuesta leída"><option value="">—</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option><option value="E">E</option></select> } @else { <span class="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1 rounded font-mono font-black text-xs" [class.bg-indigo-100]="respuestaOmr(lectura, pregunta)" [class.text-indigo-900]="respuestaOmr(lectura, pregunta)" [class.bg-slate-100]="!respuestaOmr(lectura, pregunta)" [class.text-slate-500]="!respuestaOmr(lectura, pregunta)">{{ respuestaOmr(lectura, pregunta) || '—' }}</span> }</div>
                                        <div class="flex items-center gap-1 min-w-0"><span class="text-[10px] font-extrabold text-muted-foreground">Pat:</span>@if (puedeEditarClaveOficial()) { <button type="button" (click)="abrirEdicionClave(lectura, pregunta)" class="inline-flex items-center gap-1 px-1.5 h-6 rounded font-mono font-black text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 cursor-pointer transition-colors" title="Clic para corregir clave oficial docente ante error de marcaje"><span>{{ respuestaCorrectaOmr(lectura, pregunta) || '—' }}</span><i class="pi pi-pencil text-[8px] text-indigo-500"></i></button> } @else { <span class="inline-flex items-center justify-center min-w-[1.5rem] h-6 px-1 rounded font-mono font-black text-xs bg-indigo-50 text-indigo-900">{{ respuestaCorrectaOmr(lectura, pregunta) || '—' }}</span> }</div>
                                        <div class="shrink-0 flex items-center gap-1"><span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase" [class.text-emerald-700]="estadoPreguntaOmr(lectura, pregunta) === 'CORRECTA'" [class.bg-emerald-50]="estadoPreguntaOmr(lectura, pregunta) === 'CORRECTA'" [class.text-rose-700]="estadoPreguntaOmr(lectura, pregunta) === 'INCORRECTA'" [class.bg-rose-50]="estadoPreguntaOmr(lectura, pregunta) === 'INCORRECTA'" [class.text-purple-700]="estadoPreguntaOmr(lectura, pregunta) === 'ANULADA'" [class.bg-purple-50]="estadoPreguntaOmr(lectura, pregunta) === 'ANULADA'" [class.text-amber-700]="estadoPreguntaOmr(lectura, pregunta) === 'DOBLE_MARCA'" [class.bg-amber-50]="estadoPreguntaOmr(lectura, pregunta) === 'DOBLE_MARCA'" [class.text-slate-500]="estadoPreguntaOmr(lectura, pregunta) === 'EN_BLANCO'" [class.bg-slate-100]="estadoPreguntaOmr(lectura, pregunta) === 'EN_BLANCO'" [class.text-indigo-700]="estadoPreguntaOmr(lectura, pregunta) === 'LEIDA'" [class.bg-indigo-50]="estadoPreguntaOmr(lectura, pregunta) === 'LEIDA'">{{ etiquetaEstadoPreguntaOmr(lectura, pregunta) }}</span>@if (puedeGestionarAnulacionOmr()) { <button type="button" (click)="gestionarAnulacionOmr(lectura, pregunta)" class="h-6 w-6 rounded border flex items-center justify-center text-[10px] cursor-pointer transition-colors" [class.border-purple-300]="preguntaAnuladaOmr(lectura, pregunta)" [class.bg-purple-50]="preguntaAnuladaOmr(lectura, pregunta)" [class.text-purple-700]="preguntaAnuladaOmr(lectura, pregunta)" [class.border-slate-300]="!preguntaAnuladaOmr(lectura, pregunta)" [class.text-slate-500]="!preguntaAnuladaOmr(lectura, pregunta)" [class.hover:bg-rose-50]="!preguntaAnuladaOmr(lectura, pregunta)" [class.hover:text-rose-700]="!preguntaAnuladaOmr(lectura, pregunta)" [title]="preguntaAnuladaOmr(lectura, pregunta) ? 'Reactivar pregunta' : 'Anular pregunta (con propagación a variantes)'"><i class="pi" [class.pi-replay]="preguntaAnuladaOmr(lectura, pregunta)" [class.pi-ban]="!preguntaAnuladaOmr(lectura, pregunta)"></i></button> }</div>
                                      </div>
                                    } @empty {
                                      <div class="py-4 text-center text-xs text-muted-foreground font-bold">Sin preguntas en rango 1–20</div>
                                    }
                                  </div>
                                </div>

                                <div class="space-y-1 rounded-lg border border-border/60 bg-muted/10 p-2">
                                  <div class="text-[10px] font-black uppercase text-indigo-900 px-1 pb-1 border-b border-border/50 flex items-center justify-between">
                                    <span>Columna 2 (21 al 40)</span>
                                    <span class="font-mono text-muted-foreground text-[9px]">{{ preguntasColumna2(lectura).length }} reactivos</span>
                                  </div>
                                  <div class="space-y-1 mt-1">
                                    @for (pregunta of preguntasColumna2(lectura); track pregunta) {
                                      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-xs transition-colors hover:bg-muted/40" [class.border-purple-300]="preguntaAnuladaOmr(lectura, pregunta)" [class.bg-purple-50]="preguntaAnuladaOmr(lectura, pregunta)">
                                        <div class="flex items-center gap-1.5 shrink-0"><span class="w-5 h-5 rounded bg-muted flex items-center justify-center font-mono font-black text-[10px] text-muted-foreground">{{ pregunta }}</span></div>
                                        <div class="flex items-center gap-1 min-w-0"><span class="text-[10px] font-extrabold text-muted-foreground">Est:</span>@if (puedeAjustarIncisosOmr()) { <select [value]="respuestaOmr(lectura, pregunta)" (change)="editarRespuestaOmr(lectura, pregunta, $any($event.target).value)" class="w-10 h-6 text-center font-mono font-black text-xs rounded border border-indigo-200 bg-white text-indigo-900 cursor-pointer shadow-2xs outline-none focus:ring-1 focus:ring-indigo-500" title="Ajustar respuesta leída"><option value="">—</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option><option value="E">E</option></select> } @else { <span class="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1 rounded font-mono font-black text-xs" [class.bg-indigo-100]="respuestaOmr(lectura, pregunta)" [class.text-indigo-900]="respuestaOmr(lectura, pregunta)" [class.bg-slate-100]="!respuestaOmr(lectura, pregunta)" [class.text-slate-500]="!respuestaOmr(lectura, pregunta)">{{ respuestaOmr(lectura, pregunta) || '—' }}</span> }</div>
                                        <div class="flex items-center gap-1 min-w-0"><span class="text-[10px] font-extrabold text-muted-foreground">Pat:</span>@if (puedeEditarClaveOficial()) { <button type="button" (click)="abrirEdicionClave(lectura, pregunta)" class="inline-flex items-center gap-1 px-1.5 h-6 rounded font-mono font-black text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 cursor-pointer transition-colors" title="Clic para corregir clave oficial docente ante error de marcaje"><span>{{ respuestaCorrectaOmr(lectura, pregunta) || '—' }}</span><i class="pi pi-pencil text-[8px] text-indigo-500"></i></button> } @else { <span class="inline-flex items-center justify-center min-w-[1.5rem] h-6 px-1 rounded font-mono font-black text-xs bg-indigo-50 text-indigo-900">{{ respuestaCorrectaOmr(lectura, pregunta) || '—' }}</span> }</div>
                                        <div class="shrink-0 flex items-center gap-1"><span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase" [class.text-emerald-700]="estadoPreguntaOmr(lectura, pregunta) === 'CORRECTA'" [class.bg-emerald-50]="estadoPreguntaOmr(lectura, pregunta) === 'CORRECTA'" [class.text-rose-700]="estadoPreguntaOmr(lectura, pregunta) === 'INCORRECTA'" [class.bg-rose-50]="estadoPreguntaOmr(lectura, pregunta) === 'INCORRECTA'" [class.text-purple-700]="estadoPreguntaOmr(lectura, pregunta) === 'ANULADA'" [class.bg-purple-50]="estadoPreguntaOmr(lectura, pregunta) === 'ANULADA'" [class.text-amber-700]="estadoPreguntaOmr(lectura, pregunta) === 'DOBLE_MARCA'" [class.bg-amber-50]="estadoPreguntaOmr(lectura, pregunta) === 'DOBLE_MARCA'" [class.text-slate-500]="estadoPreguntaOmr(lectura, pregunta) === 'EN_BLANCO'" [class.bg-slate-100]="estadoPreguntaOmr(lectura, pregunta) === 'EN_BLANCO'" [class.text-indigo-700]="estadoPreguntaOmr(lectura, pregunta) === 'LEIDA'" [class.bg-indigo-50]="estadoPreguntaOmr(lectura, pregunta) === 'LEIDA'">{{ etiquetaEstadoPreguntaOmr(lectura, pregunta) }}</span>@if (puedeGestionarAnulacionOmr()) { <button type="button" (click)="gestionarAnulacionOmr(lectura, pregunta)" class="h-6 w-6 rounded border flex items-center justify-center text-[10px] cursor-pointer transition-colors" [class.border-purple-300]="preguntaAnuladaOmr(lectura, pregunta)" [class.bg-purple-50]="preguntaAnuladaOmr(lectura, pregunta)" [class.text-purple-700]="preguntaAnuladaOmr(lectura, pregunta)" [class.border-slate-300]="!preguntaAnuladaOmr(lectura, pregunta)" [class.text-slate-500]="!preguntaAnuladaOmr(lectura, pregunta)" [class.hover:bg-rose-50]="!preguntaAnuladaOmr(lectura, pregunta)" [class.hover:text-rose-700]="!preguntaAnuladaOmr(lectura, pregunta)" [title]="preguntaAnuladaOmr(lectura, pregunta) ? 'Reactivar pregunta' : 'Anular pregunta (con propagación a variantes)'"><i class="pi" [class.pi-replay]="preguntaAnuladaOmr(lectura, pregunta)" [class.pi-ban]="!preguntaAnuladaOmr(lectura, pregunta)"></i></button> }</div>
                                      </div>
                                    } @empty {
                                      <div class="py-4 text-center text-xs text-muted-foreground font-bold">Sin preguntas en rango 21–40</div>
                                    }
                                  </div>
                                </div>
                              </div>
                            }

                            @if (tabActualRespuestas(lectura.pagina) === '41-60') {
                              <div class="space-y-1 rounded-lg border border-border/60 bg-muted/10 p-2 max-w-xl">
                                <div class="text-[10px] font-black uppercase text-indigo-900 px-1 pb-1 border-b border-border/50 flex items-center justify-between">
                                  <span>Columna 3 (41 al 60)</span>
                                  <span class="font-mono text-muted-foreground text-[9px]">{{ preguntasColumna3(lectura).length }} reactivos</span>
                                </div>
                                <div class="space-y-1 mt-1">
                                  @for (pregunta of preguntasColumna3(lectura); track pregunta) {
                                    <div class="flex items-center justify-between gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-xs transition-colors hover:bg-muted/40" [class.border-purple-300]="preguntaAnuladaOmr(lectura, pregunta)" [class.bg-purple-50]="preguntaAnuladaOmr(lectura, pregunta)">
                                      <div class="flex items-center gap-1.5 shrink-0"><span class="w-5 h-5 rounded bg-muted flex items-center justify-center font-mono font-black text-[10px] text-muted-foreground">{{ pregunta }}</span></div>
                                      <div class="flex items-center gap-1 min-w-0"><span class="text-[10px] font-extrabold text-muted-foreground">Est:</span>@if (puedeAjustarIncisosOmr()) { <select [value]="respuestaOmr(lectura, pregunta)" (change)="editarRespuestaOmr(lectura, pregunta, $any($event.target).value)" class="w-10 h-6 text-center font-mono font-black text-xs rounded border border-indigo-200 bg-white text-indigo-900 cursor-pointer shadow-2xs outline-none focus:ring-1 focus:ring-indigo-500" title="Ajustar respuesta leída"><option value="">—</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option><option value="E">E</option></select> } @else { <span class="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1 rounded font-mono font-black text-xs" [class.bg-indigo-100]="respuestaOmr(lectura, pregunta)" [class.text-indigo-900]="respuestaOmr(lectura, pregunta)" [class.bg-slate-100]="!respuestaOmr(lectura, pregunta)" [class.text-slate-500]="!respuestaOmr(lectura, pregunta)">{{ respuestaOmr(lectura, pregunta) || '—' }}</span> }</div>
                                      <div class="flex items-center gap-1 min-w-0"><span class="text-[10px] font-extrabold text-muted-foreground">Pat:</span>@if (puedeEditarClaveOficial()) { <button type="button" (click)="abrirEdicionClave(lectura, pregunta)" class="inline-flex items-center gap-1 px-1.5 h-6 rounded font-mono font-black text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 cursor-pointer transition-colors" title="Clic para corregir clave oficial docente ante error de marcaje"><span>{{ respuestaCorrectaOmr(lectura, pregunta) || '—' }}</span><i class="pi pi-pencil text-[8px] text-indigo-500"></i></button> } @else { <span class="inline-flex items-center justify-center min-w-[1.5rem] h-6 px-1 rounded font-mono font-black text-xs bg-indigo-50 text-indigo-900">{{ respuestaCorrectaOmr(lectura, pregunta) || '—' }}</span> }</div>
                                      <div class="shrink-0 flex items-center gap-1"><span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase" [class.text-emerald-700]="estadoPreguntaOmr(lectura, pregunta) === 'CORRECTA'" [class.bg-emerald-50]="estadoPreguntaOmr(lectura, pregunta) === 'CORRECTA'" [class.text-rose-700]="estadoPreguntaOmr(lectura, pregunta) === 'INCORRECTA'" [class.bg-rose-50]="estadoPreguntaOmr(lectura, pregunta) === 'INCORRECTA'" [class.text-purple-700]="estadoPreguntaOmr(lectura, pregunta) === 'ANULADA'" [class.bg-purple-50]="estadoPreguntaOmr(lectura, pregunta) === 'ANULADA'" [class.text-amber-700]="estadoPreguntaOmr(lectura, pregunta) === 'DOBLE_MARCA'" [class.bg-amber-50]="estadoPreguntaOmr(lectura, pregunta) === 'DOBLE_MARCA'" [class.text-slate-500]="estadoPreguntaOmr(lectura, pregunta) === 'EN_BLANCO'" [class.bg-slate-100]="estadoPreguntaOmr(lectura, pregunta) === 'EN_BLANCO'" [class.text-indigo-700]="estadoPreguntaOmr(lectura, pregunta) === 'LEIDA'" [class.bg-indigo-50]="estadoPreguntaOmr(lectura, pregunta) === 'LEIDA'">{{ etiquetaEstadoPreguntaOmr(lectura, pregunta) }}</span>@if (puedeGestionarAnulacionOmr()) { <button type="button" (click)="gestionarAnulacionOmr(lectura, pregunta)" class="h-6 w-6 rounded border flex items-center justify-center text-[10px] cursor-pointer transition-colors" [class.border-purple-300]="preguntaAnuladaOmr(lectura, pregunta)" [class.bg-purple-50]="preguntaAnuladaOmr(lectura, pregunta)" [class.text-purple-700]="preguntaAnuladaOmr(lectura, pregunta)" [class.border-slate-300]="!preguntaAnuladaOmr(lectura, pregunta)" [class.text-slate-500]="!preguntaAnuladaOmr(lectura, pregunta)" [class.hover:bg-rose-50]="!preguntaAnuladaOmr(lectura, pregunta)" [class.hover:text-rose-700]="!preguntaAnuladaOmr(lectura, pregunta)" [title]="preguntaAnuladaOmr(lectura, pregunta) ? 'Reactivar pregunta' : 'Anular pregunta (con propagación a variantes)'"><i class="pi" [class.pi-replay]="preguntaAnuladaOmr(lectura, pregunta)" [class.pi-ban]="!preguntaAnuladaOmr(lectura, pregunta)"></i></button> }</div>
                                    </div>
                                  } @empty {
                                    <div class="py-6 text-center text-xs text-muted-foreground font-semibold">
                                      <i class="pi pi-info-circle mr-1.5 text-indigo-500"></i>
                                      Esta evaluación no contiene preguntas en el rango 41–60 (reactivos programados: {{ lectura.totalReactivos || 30 }}).
                                    </div>
                                  }
                                </div>
                              </div>
                            }
                          </div>
                        </div>
                      </div>
                      @if (lectura.mensaje) { <div class="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{{ lectura.mensaje }}</div> }
                    </div>
                  }
                </div>
                }
              }
            </div>

            <div class="p-4 border-t border-border flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button (click)="cerrarCalificacionOmr()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer">Cerrar</button>
              @if (resultadoCalificacionOmr(); as resultado) {
                <button (click)="confirmarCalificacion(resultado)" [disabled]="!todasPaginasCalificadas(resultado) || guardandoCalificacionOmr()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi" [class.pi-spin]="guardandoCalificacionOmr()" [class.pi-spinner]="guardandoCalificacionOmr()" [class.pi-check]="!guardandoCalificacionOmr()"></i> {{ guardandoCalificacionOmr() ? 'Guardando ajustes...' : ((evaluacionSeleccionadaOmr()?.etapa === 'Calificado' || evaluacionSeleccionadaOmr()?.etapa === 'Confirmado') ? 'Guardar y actualizar calificaciones' : 'Guardar resultados y pasar a Calificado') }}</button>
              }
            </div>
          </div>
        </div>
      }

      <!-- MODAL: GESTIÓN DE PATRONES DE DOCENTE Y ANULACIONES POR VARIANTE -->
      @if (dialogGestionPatronesAnulaciones()) {
        <div class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-[60] animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-5xl w-full max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
            <!-- Modal Header -->
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0 bg-gradient-to-r from-indigo-900 via-indigo-950 to-slate-900 text-white">
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-[10px] font-black uppercase tracking-widest text-indigo-300 bg-white/10 px-2 py-0.5 rounded">Auditoría y Excepciones</span>
                  <span class="text-[10px] font-bold text-white/70">{{ evaluacionSeleccionadaOmr()?.etapa }}</span>
                </div>
                <h3 class="text-base sm:text-lg font-black mt-1 flex items-center gap-2">
                  <i class="pi pi-sliders-h text-indigo-400"></i>
                  Patrones del Docente y Anulaciones por Variante
                </h3>
                <p class="text-xs text-indigo-200/80 mt-0.5 font-medium">
                  {{ evaluacionSeleccionadaOmr()?.codigo }} · {{ evaluacionSeleccionadaOmr()?.materia }} · Docente: {{ evaluacionSeleccionadaOmr()?.docenteNombre || 'Docente asignado' }} · {{ evaluacionSeleccionadaOmr()?.tipo || 'Parcial' }}
                </p>
              </div>
              <button type="button" (click)="cerrarGestionPatronesAnulaciones()" aria-label="Cerrar modal" class="h-8 w-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <!-- Modal Content -->
            <div class="p-5 overflow-y-auto space-y-4 flex-1">
              @if (cargandoPatronGestion()) {
                <div class="py-16 text-center text-xs font-bold text-muted-foreground">
                  <i class="pi pi-spin pi-spinner text-2xl text-indigo-600 mb-2"></i>
                  <p>Cargando patrones oficiales y variantes del examen...</p>
                </div>
              } @else if (errorPatronGestion()) {
                <div class="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs font-bold text-rose-900 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-exclamation-triangle text-rose-600 text-base"></i>
                    <span>{{ errorPatronGestion() }}</span>
                  </div>
                  <button type="button" (click)="evaluacionSeleccionadaOmr() && cargarPatronGestion(evaluacionSeleccionadaOmr()!.id)" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer">
                    Reintentar
                  </button>
                </div>
              } @else {
                @if (patronGestionOmr(); as patron) {
                <!-- Info banner -->
                <div class="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="flex items-start gap-2.5">
                    <i class="pi pi-info-circle text-indigo-600 text-base mt-0.5 shrink-0"></i>
                    <div>
                      <span class="font-bold">Control oficial de claves y anulación de preguntas.</span>
                      <p class="text-[11px] text-indigo-900/80 mt-0.5">
                        Seleccione una variante para ver el patrón del docente. Puede <strong>modificar la clave oficial</strong> ante errores de marcaje del docente o <strong>anular preguntas ambiguas</strong>. Todo cambio recalibrará automáticamente las calificaciones del lote.
                      </p>
                    </div>
                  </div>
                  @if (resultadoCalificacionOmr()?.resultados?.length) {
                    <button type="button" (click)="recalibrarLoteCompletoConPatronActual(true)" [disabled]="recalibrandoLoteMemoria()" class="shrink-0 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50">
                      <i class="pi" [class.pi-spin]="recalibrandoLoteMemoria()" [class.pi-spinner]="recalibrandoLoteMemoria()" [class.pi-bolt]="!recalibrandoLoteMemoria()"></i>
                      <span>Recalibrar notas del lote ({{ resultadoCalificacionOmr()?.resultados?.length }} cartillas)</span>
                    </button>
                  }
                </div>

                <!-- Tabs de Variantes -->
                <div class="flex items-center gap-2 border-b border-border pb-2 overflow-x-auto">
                  <span class="text-xs font-black uppercase tracking-wider text-muted-foreground mr-1 shrink-0">Variantes:</span>
                  @for (v of patron.variantes; track v.letra) {
                    <button type="button"
                            (click)="varianteActivaGestion.set(v.letra)"
                            class="px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition-all border shrink-0"
                            [class.bg-indigo-600]="varianteActivaGestion() === v.letra"
                            [class.text-white]="varianteActivaGestion() === v.letra"
                            [class.border-indigo-600]="varianteActivaGestion() === v.letra"
                            [class.shadow-sm]="varianteActivaGestion() === v.letra"
                            [class.bg-card]="varianteActivaGestion() !== v.letra"
                            [class.text-foreground]="varianteActivaGestion() !== v.letra"
                            [class.border-border]="varianteActivaGestion() !== v.letra"
                            [class.hover:bg-muted]="varianteActivaGestion() !== v.letra">
                      <span>Variante {{ v.letra }}</span>
                      <span class="text-[10px] font-mono opacity-80">({{ v.totalPreguntas || 30 }}p)</span>
                      @if (conteoAnuladasEnVarianteGestion(v.letra) > 0) {
                        <span class="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] font-black leading-none">
                          {{ conteoAnuladasEnVarianteGestion(v.letra) }} anulada(s)
                        </span>
                      }
                    </button>
                  }
                </div>

                <!-- Resumen de la variante activa -->
                @if (varianteGestionActual(); as variante) {
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div class="p-3 rounded-xl bg-muted/40 border border-border">
                      <span class="text-[10px] font-black uppercase text-muted-foreground">Reactivos Totales</span>
                      <p class="text-lg font-black text-foreground font-mono mt-0.5">{{ variante.totalPreguntas || 30 }}</p>
                    </div>
                    <div class="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                      <span class="text-[10px] font-black uppercase text-emerald-800">Reactivos Válidos</span>
                      <p class="text-lg font-black text-emerald-900 font-mono mt-0.5">{{ conteoPreguntasValidasEnVarianteGestion(variante) }}</p>
                    </div>
                    <div class="p-3 rounded-xl border" [class.bg-rose-50]="conteoAnuladasEnVarianteGestion(variante.letra) > 0" [class.border-rose-200]="conteoAnuladasEnVarianteGestion(variante.letra) > 0" [class.bg-slate-50]="conteoAnuladasEnVarianteGestion(variante.letra) === 0" [class.border-border]="conteoAnuladasEnVarianteGestion(variante.letra) === 0">
                      <span class="text-[10px] font-black uppercase" [class.text-rose-800]="conteoAnuladasEnVarianteGestion(variante.letra) > 0" [class.text-muted-foreground]="conteoAnuladasEnVarianteGestion(variante.letra) === 0">Reactivos Anulados</span>
                      <p class="text-lg font-black font-mono mt-0.5" [class.text-rose-700]="conteoAnuladasEnVarianteGestion(variante.letra) > 0" [class.text-foreground]="conteoAnuladasEnVarianteGestion(variante.letra) === 0">{{ conteoAnuladasEnVarianteGestion(variante.letra) }}</p>
                    </div>
                    <div class="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200">
                      <span class="text-[10px] font-black uppercase text-indigo-800">Estudiantes Asignados</span>
                      <p class="text-lg font-black text-indigo-900 font-mono mt-0.5">{{ variante.estudiantes?.length || 0 }}</p>
                    </div>
                  </div>

                  <!-- Grid de preguntas y claves de la variante -->
                  <div class="rounded-xl border border-border overflow-hidden">
                    <div class="px-4 py-2.5 bg-muted/60 border-b border-border flex items-center justify-between text-xs font-black">
                      <span>Preguntas y claves oficiales · Variante {{ variante.letra }}</span>
                      <span class="text-muted-foreground text-[11px] font-normal">Haga clic en <strong>Modificar Clave</strong> o <strong>Anular</strong> para gestionar cada pregunta</span>
                    </div>

                    <div class="divide-y divide-border max-h-[46vh] overflow-y-auto">
                      @for (p of preguntasDeVarianteGestion(); track p) {
                        <div class="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                             [class.bg-rose-50]="esPreguntaAnuladaEnVarianteGestion(p)">
                          <!-- Info de la pregunta -->
                          <div class="flex items-center gap-3">
                            <span class="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 font-mono font-black text-xs flex items-center justify-center shrink-0">
                              #{{ p }}
                            </span>
                            <div>
                              <div class="flex items-center gap-2">
                                <span class="text-xs font-bold text-foreground">Pregunta {{ p }}</span>
                                @if (esPreguntaAnuladaEnVarianteGestion(p)) {
                                  <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-black flex items-center gap-1">
                                    <i class="pi pi-ban text-[9px]"></i> ANULADA
                                  </span>
                                } @else {
                                  <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black flex items-center gap-1">
                                    <i class="pi pi-check text-[9px]"></i> ACTIVA
                                  </span>
                                }
                              </div>
                              @if (esPreguntaAnuladaEnVarianteGestion(p)) {
                                <p class="text-[11px] text-rose-700 font-medium mt-0.5">
                                  <i class="pi pi-info-circle text-[10px] mr-1"></i>
                                  Motivo: {{ motivoAnulacionEnVarianteGestion(p) || 'Excepción administrativa' }}
                                </p>
                              }
                            </div>
                          </div>

                          <!-- Clave Oficial y Acciones -->
                          <div class="flex items-center gap-3 shrink-0 self-end sm:self-center">
                            <!-- Clave oficial badge -->
                            <div class="flex items-center gap-1.5">
                              <span class="text-[10px] font-black uppercase text-muted-foreground">Clave oficial:</span>
                              <span class="min-w-[2rem] h-7 px-2 rounded-lg font-mono font-black text-sm flex items-center justify-center shadow-2xs border"
                                    [class.line-through]="esPreguntaAnuladaEnVarianteGestion(p)"
                                    [class.bg-rose-100]="esPreguntaAnuladaEnVarianteGestion(p)"
                                    [class.text-rose-700]="esPreguntaAnuladaEnVarianteGestion(p)"
                                    [class.border-rose-300]="esPreguntaAnuladaEnVarianteGestion(p)"
                                    [class.bg-indigo-600]="!esPreguntaAnuladaEnVarianteGestion(p)"
                                    [class.text-white]="!esPreguntaAnuladaEnVarianteGestion(p)"
                                    [class.border-indigo-600]="!esPreguntaAnuladaEnVarianteGestion(p)">
                                {{ claveOficialEnVarianteGestion(p) }}
                              </span>
                            </div>

                            <!-- Botones de Acción -->
                            <div class="flex items-center gap-1.5">
                              <button type="button"
                                      (click)="abrirEdicionClaveDesdePatron(p)"
                                      [disabled]="guardandoEdicionClaveOmr()"
                                      class="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs disabled:opacity-50"
                                      title="Modificar clave oficial ante error del docente">
                                <i class="pi pi-pencil text-[10px] text-indigo-600"></i>
                                <span>Modificar clave</span>
                              </button>

                              @if (esPreguntaAnuladaEnVarianteGestion(p)) {
                                <button type="button"
                                        (click)="reactivarPreguntaDesdePatron(p)"
                                        [disabled]="guardandoAnulacionOmr()"
                                        class="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs disabled:opacity-50"
                                        title="Reactivar esta pregunta para que vuelva a computar">
                                  <i class="pi pi-replay text-[10px] text-emerald-600"></i>
                                  <span>Reactivar</span>
                                </button>
                              } @else {
                                <button type="button"
                                        (click)="abrirAnulacionDesdePatron(p)"
                                        [disabled]="guardandoAnulacionOmr()"
                                        class="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs disabled:opacity-50"
                                        title="Anular pregunta con motivo justificado">
                                  <i class="pi pi-ban text-[10px] text-rose-600"></i>
                                  <span>Anular</span>
                                </button>
                              }
                            </div>
                          </div>
                        </div>
                      }
                    </div>
                  </div>

                  <!-- Lista desplegable opcional de estudiantes de la variante -->
                  @if (variante.estudiantes?.length) {
                    <details class="rounded-xl border border-border bg-slate-50/70 overflow-hidden">
                      <summary class="cursor-pointer px-4 py-2.5 text-xs font-bold text-indigo-900 flex items-center justify-between">
                        <span>Ver estudiantes asignados a la Variante {{ variante.letra }} ({{ variante.estudiantes?.length }})</span>
                        <i class="pi pi-chevron-down text-xs text-indigo-600"></i>
                      </summary>
                      <div class="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 border-t border-border">
                        @for (est of variante.estudiantes; track est.codigoEstudiante) {
                          <div class="text-[11px] text-foreground flex items-center gap-2 p-1.5 rounded bg-white border border-border">
                            <span class="font-mono font-black text-indigo-800">{{ est.codigoEstudiante }}</span>
                            <span class="text-muted-foreground truncate">{{ est.nombreCompleto }}</span>
                          </div>
                        }
                      </div>
                    </details>
                  }
                }
              }
            }
            </div>

            <!-- Modal Footer -->
            <div class="p-4 border-t border-border flex flex-wrap items-center justify-between gap-3 shrink-0 bg-muted/20">
              <span class="text-[11px] text-muted-foreground font-medium">
                <i class="pi pi-shield mr-1 text-indigo-600"></i>
                Acción restringida a Administrador y Responsable de Evaluaciones. Todos los cambios se auditan.
              </span>
              <div class="flex items-center gap-2">
                @if (resultadoCalificacionOmr()?.resultados?.length) {
                  <button type="button"
                          (click)="recalibrarLoteCompletoConPatronActual(true)"
                          [disabled]="recalibrandoLoteMemoria()"
                          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-xs disabled:opacity-50">
                    <i class="pi" [class.pi-spin]="recalibrandoLoteMemoria()" [class.pi-spinner]="recalibrandoLoteMemoria()" [class.pi-bolt]="!recalibrandoLoteMemoria()"></i>
                    <span>Recalibrar notas del lote en memoria</span>
                  </button>
                }
                <button type="button"
                        (click)="cerrarGestionPatronesAnulaciones()"
                        class="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black cursor-pointer shadow-xs">
                  Cerrar y volver a la inspección
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: ANULACIÓN DE PREGUNTA OMR -->
      @if (dialogAnulacionOmr()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-[70] animate-fade-in">
          <div class="bg-card border border-rose-200 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4">
              <div><p class="text-[10px] font-black uppercase tracking-widest text-rose-700">Excepción de calificación</p><h3 class="text-lg font-black text-foreground">Anular pregunta OMR</h3><p class="text-xs text-muted-foreground">La anulación se aplicará a todos los estudiantes de esta variante.</p></div>
              <button type="button" (click)="cerrarDialogoAnulacionOmr()" [disabled]="guardandoAnulacionOmr()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"><i class="pi pi-times"></i></button>
            </div>
            <div class="p-5 space-y-4">
              @if (preguntaSeleccionadaAnulacionOmr(); as seleccion) {
                <div class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950"><strong>Variante {{ seleccion.letraVariante || seleccion.lectura?.letraVariante || '—' }} · Pregunta {{ seleccion.pregunta }}</strong><p class="mt-1 text-xs">La respuesta se conservará para auditoría, pero dejará de contar en la nota.</p></div>
              }

              @if (cargandoVariantesVinculadasAnulacion()) {
                <div class="py-2 text-center text-xs text-muted-foreground">
                  <i class="pi pi-spin pi-spinner mr-1"></i> Buscando variantes vinculadas...
                </div>
              } @else if (variantesVinculadasAnulacion().length > 0) {
                <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs text-indigo-950 space-y-2">
                  <div class="font-bold flex items-center gap-1.5 text-indigo-900">
                    <i class="pi pi-link text-indigo-700"></i>
                    Variantes vinculadas detectadas (mismo reactivo de banco):
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    @for (v of variantesVinculadasAnulacion(); track v.letraVariante) {
                      <span class="px-2 py-0.5 rounded bg-white border border-indigo-200 font-mono font-bold text-[10px] text-indigo-900">
                        Variante {{ v.letraVariante }} · Pregunta {{ v.numeroPregunta }}
                      </span>
                    }
                  </div>
                  <label class="flex items-center gap-2 cursor-pointer font-bold text-indigo-950 pt-1">
                    <input type="checkbox" [ngModel]="propagarAnulacionOmr()" (ngModelChange)="propagarAnulacionOmr.set($event)" class="rounded text-indigo-600 h-4 w-4" />
                    <span>Propagar anulación a las demás variantes vinculadas</span>
                  </label>
                </div>
              }

              <label class="block text-xs font-black text-foreground">Motivo <span class="text-rose-600">*</span><textarea [(ngModel)]="motivoAnulacionOmr" rows="4" maxlength="500" placeholder="Ej. Error de impresión, pregunta ambigua..." class="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-rose-400" [disabled]="guardandoAnulacionOmr()"></textarea></label>
              <p class="text-[10px] text-muted-foreground">Este registro quedará en la bitácora con el usuario y la fecha. Solo el administrador y el responsable de evaluaciones pueden realizar esta acción.</p>
            </div>
            <div class="p-4 border-t border-border flex justify-end gap-2"><button type="button" (click)="cerrarDialogoAnulacionOmr()" [disabled]="guardandoAnulacionOmr()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer disabled:opacity-50">Cancelar</button><button type="button" (click)="confirmarAnulacionOmr()" [disabled]="guardandoAnulacionOmr() || motivoAnulacionOmr.trim().length < 5" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi" [class.pi-spin]="guardandoAnulacionOmr()" [class.pi-spinner]="guardandoAnulacionOmr()" [class.pi-ban]="!guardandoAnulacionOmr()"></i> {{ guardandoAnulacionOmr() ? 'Guardando...' : 'Anular pregunta' }}</button></div>
          </div>
        </div>
      }

      <!-- MODAL: NOTAS OMR -->
      @if (dialogNotasOmr()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-border rounded-2xl max-w-5xl w-full max-h-[90vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0"><div><h3 class="text-sm font-black text-foreground">Notas OMR de la evaluación</h3><p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaNotas()?.codigo }} · resultados guardados en el servidor</p></div><button (click)="cerrarNotasOmr()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button></div>
            <div class="p-5 overflow-y-auto">
              @if (cargandoNotasOmr()) { <div class="py-12 text-center text-xs font-bold text-muted-foreground"><i class="pi pi-spin pi-spinner text-xl text-purple-700"></i><p class="mt-2">Cargando notas...</p></div> }
              @if (!cargandoNotasOmr() && notasOmr().length > 0) {
                <section class="mb-4 rounded-xl border border-border bg-muted/20 p-4" aria-label="Escaneados guardados">
                  <h4 class="text-sm font-black text-foreground">Escaneados de la evaluación</h4>
                  <p class="mt-1 text-xs text-muted-foreground">Consulta el archivo original completo y recorre sus páginas. Las notas permanecen guardadas.</p>
                  <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div class="flex flex-wrap gap-2">
                      @for (archivo of escaneadosNotasOmr(); track archivo.id) {
                        <button type="button" (click)="verEscaneadoOmr(archivo.id)" class="rounded-lg border border-border bg-card px-3 py-2 text-xs font-bold text-primary hover:bg-muted cursor-pointer" [attr.aria-pressed]="escaneadoOmrSeleccionado() === archivo.id">
                          <i class="pi pi-eye mr-1"></i> Ver escaneado {{ $index + 1 }} · {{ archivo.estudiantes }} estudiante(s)
                        </button>
                      } @empty {
                        <p class="text-xs text-muted-foreground">Estas calificaciones no tienen un escaneado asociado.</p>
                      }
                    </div>
                    @if (puedeRecalificar(evaluacionSeleccionadaNotas()!)) {
                      <button type="button" (click)="reEscanearDesdeNotas()" 
                              title="Cargar nuevo escaneado OMR y volver a calificar"
                              aria-label="Cargar nuevo escaneado OMR y volver a calificar"
                              class="rounded-xl border border-indigo-200 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm transition">
                        <i class="pi pi-upload"></i>
                        <span>Cargar nuevo escaneado OMR y volver a calificar</span>
                      </button>
                    }
                  </div>
                  @if (cargandoEscaneadoOmr()) {
                    <p role="status" class="mt-3 text-xs text-muted-foreground"><i class="pi pi-spin pi-spinner mr-1"></i> Cargando escaneado...</p>
                  }
                  @if (errorEscaneadoOmr(); as error) {
                    <p role="alert" class="mt-3 text-xs text-foreground">{{ error }}</p>
                  }
                  @if (previewEscaneadoGuardado(); as preview) {
                    <div class="mt-3 flex justify-end">
                      <button type="button" (click)="cerrarEscaneadoOmr()" class="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer">Ocultar escaneado</button>
                    </div>
                    @if (preview.pdf) {
                      <iframe [src]="preview.segura" title="Escaneado original de la evaluación" class="mt-2 w-full h-[65vh] rounded-lg border border-border bg-card"></iframe>
                    } @else {
                      <img [src]="preview.url" alt="Escaneado original de la evaluación" class="mt-2 max-w-full h-auto rounded-lg border border-border" />
                    }
                  }
                </section>
              }
              @if (!cargandoNotasOmr()) {
                <div class="mb-3 flex items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border">
                  <div class="text-xs text-muted-foreground flex items-center gap-2">
                    <span>Calificaciones registradas: <strong class="text-foreground">{{ totalCalificadosOmr() }} de {{ notasOmr().length }}</strong></span>
                    @if (totalReprogramados() > 0) {
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                        <i class="pi pi-calendar-clock text-[9px]"></i> {{ totalReprogramados() }} reprogramado(s)
                      </span>
                    }
                  </div>
                  <div class="flex items-center gap-2">
                    <button type="button" (click)="sincronizarNominaDesdeNotas()" [disabled]="sincronizandoNomina() || cargandoNotasOmr()" class="px-2.5 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors" title="Sincronizar nómina oficial con el SEA por toma de grupos tardía">
                      <i class="pi" [class.pi-spin]="sincronizandoNomina()" [class.pi-spinner]="sincronizandoNomina()" [class.pi-sync]="!sincronizandoNomina()"></i>
                      <span>{{ sincronizandoNomina() ? 'Sincronizando...' : 'Sincronizar nómina (Toma de grupos)' }}</span>
                    </button>
                    @if (puedeRegistrarReprogramacion()) {
                      <button type="button" (click)="abrirModalReprogramarNueva()" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors">
                        <i class="pi pi-calendar-plus text-xs"></i> + Registrar examen reprogramado
                      </button>
                    }
                  </div>
                </div>
              }
              @if (!cargandoNotasOmr() && notasOmr().length === 0) {
                <div class="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-5 text-xs text-amber-900">
                  Todavía no existen estudiantes en la nómina para esta evaluación.
                </div>
              }
              @else if (!cargandoNotasOmr()) {
                <div class="border border-border rounded-xl overflow-hidden">
                  <div class="grid grid-cols-[40px_1fr_75px_75px_65px_65px_95px_130px] gap-2 bg-muted/60 px-3 py-2 text-[10px] font-black uppercase text-muted-foreground items-center">
                    <span>N°</span><span>Estudiante</span><span>Variante</span><span class="text-center">Aciertos</span><span>/60</span><span>/100</span><span>Estado</span><span class="text-right">Acción</span>
                  </div>
                  <div class="divide-y divide-border">
                    @for (nota of notasOmr(); track (nota.id || nota.codigoEstudiante)) {
                      <div class="grid grid-cols-[40px_1fr_75px_75px_65px_65px_95px_130px] gap-2 px-3 py-2.5 items-center text-xs" [class.bg-slate-50]="!nota.id">
                        <span class="font-mono text-muted-foreground">{{ $index + 1 }}</span>
                        <span>
                          <strong class="block">{{ nota.codigoEstudiante }}</strong>
                          <span class="text-[10px] text-muted-foreground block">{{ nota.estudianteNombreCompleto }}</span>
                          @if (nota.esReprogramado) {
                            <span class="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-200" [title]="'Examen oral reprogramado: ' + (nota.fechaExamenReprogramado || '') + '\nMotivo: ' + (nota.motivoReprogramacion || '') + (nota.comprobanteReprogramacion ? '\nComprobante: ' + nota.comprobanteReprogramacion : '')">
                              <i class="pi pi-comments text-[8px]"></i> Oral: {{ nota.fechaExamenReprogramado }}
                            </span>
                          }
                        </span>
                        <span class="font-black text-indigo-700">TIPO {{ nota.letraVariante }}</span>
                        <span class="text-center font-mono font-bold" [class.text-rose-600]="nota.estadoCalificacion === 'ANULADO'" [class.text-slate-700]="nota.estadoCalificacion !== 'ANULADO'">
                          {{ !nota.id ? '—' : (nota.estadoCalificacion === 'ANULADO' ? ('0/' + nota.totalReactivos) : (nota.aciertos + '/' + nota.totalReactivos)) }}
                        </span>
                        <strong [class.text-rose-600]="nota.estadoCalificacion === 'ANULADO'">{{ !nota.id ? '—' : (nota.estadoCalificacion === 'ANULADO' ? '0' : nota.notaSobre60) }}</strong>
                        <strong [class.text-rose-600]="nota.estadoCalificacion === 'ANULADO'">{{ !nota.id ? '—' : (nota.estadoCalificacion === 'ANULADO' ? '0' : nota.notaSobre100) }}</strong>
                        <div class="flex flex-col gap-1 items-start">
                          <span class="text-[10px] font-black px-1.5 py-0.5 rounded"
                                [class.text-emerald-700]="nota.estadoCalificacion === 'APROBADO'"
                                [class.text-amber-700]="nota.estadoCalificacion === 'REPROBADO'"
                                [class.text-rose-700]="nota.estadoCalificacion === 'ANULADO'"
                                [class.text-slate-500]="nota.estadoCalificacion === 'SIN_CALIFICACION'"
                                [class.bg-slate-100]="nota.estadoCalificacion === 'SIN_CALIFICACION'">
                            {{ nota.estadoCalificacion === 'SIN_CALIFICACION' ? 'SIN NOTA / AUSENTE' : nota.estadoCalificacion }}
                          </span>
                          @if (nota.sincronizadoSea) {
                            <span class="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[8px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200" [title]="'Sincronizado con SEA: ' + (nota.fechaSincronizacionSea || '') + (nota.sincronizadoSeaPor ? ' por ' + nota.sincronizadoSeaPor : '')">
                              <i class="pi pi-check text-[7px]"></i> SEA
                            </span>
                          } @else if (nota.id && nota.estadoCalificacion !== 'SIN_CALIFICACION') {
                            <span class="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[8px] font-bold bg-amber-50 text-amber-800 border border-amber-200" title="Calificación pendiente de sincronizar con el SEA">
                              <i class="pi pi-clock text-[7px]"></i> Pend. SEA
                            </span>
                          }
                        </div>
                        <div class="flex items-center justify-end gap-1">
                          @if (puedeRegistrarReprogramacion()) {
                            <button type="button" (click)="abrirModalReprogramar(nota)" class="px-1.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold cursor-pointer transition-colors shadow-2xs" [title]="nota.esReprogramado ? 'Editar reprogramación oral' : (!nota.id ? 'Asignar calificación a rezagado / ausente' : 'Registrar nota por examen oral reprogramado')">
                              <i class="pi pi-file-edit mr-0.5"></i>{{ nota.esReprogramado ? 'Editar' : (!nota.id ? 'Asignar nota' : 'Reprog.') }}
                            </button>
                          }
                          @if (puedeAnularExamenEstudiante() && nota.id) {
                            @if (nota.estadoCalificacion === 'ANULADO') {
                              <button type="button" (click)="abrirAnulacionExamenEstudiante({ codigo: nota.codigoEstudiante, nombre: nota.estudianteNombreCompleto, anulado: true, calificacionId: nota.id })" class="px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer transition-colors shadow-2xs">Restaurar</button>
                            } @else {
                              <button type="button" (click)="abrirAnulacionExamenEstudiante({ codigo: nota.codigoEstudiante, nombre: nota.estudianteNombreCompleto, anulado: false, calificacionId: nota.id })" class="px-1.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer transition-colors shadow-2xs">Anular</button>
                            }
                            @if (!nota.sincronizadoSea && !nota.esReprogramado) {
                              <button type="button" (click)="quitarCalificacionOmrEstudiante(nota)" [disabled]="eliminandoCalificacionOmrCodigo() === nota.codigoEstudiante" class="px-1.5 py-1 rounded bg-white hover:bg-rose-50 text-rose-800 border border-rose-300 text-[10px] font-bold cursor-pointer transition-colors shadow-2xs disabled:opacity-50" title="Eliminar esta lectura OMR errónea y dejar al estudiante sin calificación">
                                <i class="pi" [class.pi-spin]="eliminandoCalificacionOmrCodigo() === nota.codigoEstudiante" [class.pi-spinner]="eliminandoCalificacionOmrCodigo() === nota.codigoEstudiante" [class.pi-trash]="eliminandoCalificacionOmrCodigo() !== nota.codigoEstudiante"></i> Quitar
                              </button>
                            }
                          }
                        </div>
                      </div>
                    }
                  </div>
                </div>
              }
            </div>
            <div class="p-4 border-t border-border flex justify-end shrink-0"><button (click)="cerrarNotasOmr()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black cursor-pointer">Cerrar</button></div>
          </div>
        </div>
      }

      <!-- MODAL: REPROGRAMACIÓN DE CALIFICACIÓN (OMR / SIN CARTILLA) -->
      @if (dialogReprogramarEstudiante()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-[70] animate-fade-in">
          <div class="bg-card border border-amber-300 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div class="p-5 border-b border-border bg-amber-500/5 flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 border border-amber-300">
                  <i class="pi pi-calendar-plus text-lg"></i>
                </div>
                <div>
                  <p class="text-[10px] font-black uppercase tracking-widest text-amber-700">{{ (estudianteSeleccionadoReprogramar()?.nota60 === null && !estudianteSeleccionadoReprogramar()?.esReprogramado) ? 'Calificación Extemporánea' : 'Evaluación Extraordinaria' }}</p>
                  <h3 class="text-base font-black text-foreground">{{ (estudianteSeleccionadoReprogramar()?.nota60 === null && !estudianteSeleccionadoReprogramar()?.esReprogramado) ? 'Asignar Calificación a Rezagado / Ausente' : (estudianteSeleccionadoReprogramar()?.esReprogramado ? 'Editar Calificación por Reprogramación' : 'Calificación por Reprogramación') }}</h3>
                  <p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaNotas()?.codigo || evaluacionSeleccionadaOmr()?.codigo || evaluacionSeleccionadaNotasDocente()?.codigo }} · {{ evaluacionSeleccionadaNotas()?.materia || evaluacionSeleccionadaOmr()?.materia || evaluacionSeleccionadaNotasDocente()?.materia }} · {{ evaluacionSeleccionadaNotas()?.grupo || evaluacionSeleccionadaOmr()?.grupo || evaluacionSeleccionadaNotasDocente()?.grupo }}</p>
                </div>
              </div>
              <button type="button" (click)="cerrarModalReprogramar()" [disabled]="guardandoReprogramacion()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50">
                <i class="pi pi-times text-base"></i>
              </button>
            </div>

            <div class="p-5 overflow-y-auto space-y-4 text-xs">
              <!-- Selección o visualización del estudiante -->
              @if (estudianteSeleccionadoReprogramar(); as est) {
                <div class="p-3 bg-muted/40 rounded-xl border border-border">
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <span class="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Estudiante a calificar</span>
                      <p class="font-bold text-sm text-foreground">{{ est.nombre || 'Estudiante nómina' }}</p>
                      <p class="font-mono text-xs text-muted-foreground">{{ est.codigo }}{{ est.variante ? ' · Variante ' + est.variante : '' }}</p>
                    </div>
                    @if (est.esReprogramado) {
                      <span class="px-2 py-1 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                        Ya reprogramado
                      </span>
                    }
                  </div>
                </div>
              } @else {
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">Seleccionar estudiante de la nómina oficial *</label>
                  @if (cargandoNominaReprogramacion()) {
                    <div class="p-3 text-center text-muted-foreground italic">Cargando nómina oficial...</div>
                  } @else {
                    <select (change)="seleccionarEstudianteNomina($any($event.target).value)" class="w-full px-3 py-2 rounded-xl border border-input bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500">
                      <option value="">-- Seleccionar estudiante --</option>
                      @for (est of nominaEstudiantesReprogramacion(); track est.codigoEstudiante) {
                        <option [value]="est.codigoEstudiante">
                          {{ est.codigoEstudiante }} - {{ est.nombreCompleto }} {{ est.letraVariante ? '(Var ' + est.letraVariante + ') ' : '' }}{{ est.esReprogramado ? '[REPROGRAMADO]' : (est.yaCalificado ? '[CALIFICADO]' : '[SIN CARTILLA / AUSENTE]') }}
                        </option>
                      }
                    </select>
                  }
                </div>
              }

              <!-- Fecha del examen reprogramado -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-1">Fecha en que se tomó el examen reprogramado *</label>
                <input type="date" [value]="reprogramacionFechaExamen()" (input)="reprogramacionFechaExamen.set($any($event.target).value)" class="w-full px-3 py-2 rounded-xl border border-input bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500" />
                <p class="text-[10px] text-muted-foreground mt-0.5">Fecha del examen reprogramado remitido por el docente a Evaluaciones.</p>
              </div>

              <!-- Calificaciones /100 y /60 -->
              <div class="grid grid-cols-2 gap-3 p-3 bg-muted/20 rounded-xl border border-border">
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">Nota sobre 100 *</label>
                  <input type="number" min="0" max="100" step="0.5" [value]="reprogramacionNota100() ?? ''" (input)="alCambiarNota100($any($event.target).value)" placeholder="Ej. 75" class="w-full px-3 py-2 rounded-xl border border-input bg-background font-bold text-foreground text-sm focus:ring-2 focus:ring-amber-500" />
                  <p class="text-[10px] text-muted-foreground mt-0.5">Escala estándar institucional (0 - 100).</p>
                </div>
                <div>
                  <label class="block text-[11px] font-black uppercase text-foreground mb-1">Nota sobre 60 (Ponderada)</label>
                  <input type="number" min="0" max="60" step="0.5" [value]="reprogramacionNota60() ?? ''" (input)="alCambiarNota60($any($event.target).value)" placeholder="Ej. 45" class="w-full px-3 py-2 rounded-xl border border-input bg-background font-bold text-foreground text-sm focus:ring-2 focus:ring-amber-500" />
                  <p class="text-[10px] text-muted-foreground mt-0.5">Calculada automáticamente: (Nota * 0.6).</p>
                </div>
                <div class="col-span-2 flex items-center justify-between pt-1 border-t border-border/50">
                  <span class="text-xs text-muted-foreground font-semibold">Estado resultante:</span>
                  @if (reprogramacionNota100() !== null) {
                    @if (reprogramacionNota100()! >= 51) {
                      <span class="px-2 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                        APROBADO (≥ 51)
                      </span>
                    } @else {
                      <span class="px-2 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-800 border border-amber-300">
                        REPROBADO (&lt; 51)
                      </span>
                    }
                  } @else {
                    <span class="text-muted-foreground italic text-[11px]">Ingrese la calificación</span>
                  }
                </div>
              </div>

              <!-- N° Comprobante / Recibo -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-1">N° Comprobante / Recibo de Pago (Opcional)</label>
                <input type="text" [value]="reprogramacionComprobante()" (input)="reprogramacionComprobante.set($any($event.target).value)" placeholder="Ej. REC-09824 / Caja Central" class="w-full px-3 py-2 rounded-xl border border-input bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500" />
              </div>

              <!-- Motivo / Justificación -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-1">Motivo / Justificación académica *</label>
                <textarea [value]="reprogramacionMotivo()" (input)="reprogramacionMotivo.set($any($event.target).value)" rows="2" placeholder="Describa el motivo de la reprogramación..." class="w-full px-3 py-2 rounded-xl border border-input bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 resize-none"></textarea>
              </div>

              <!-- Observaciones -->
              <div>
                <label class="block text-[11px] font-black uppercase text-foreground mb-1">Observaciones del examen reprogramado (Opcional)</label>
                <textarea [value]="reprogramacionObservaciones()" (input)="reprogramacionObservaciones.set($any($event.target).value)" rows="2" placeholder="Detalles de los reactivos evaluados, modalidad de examen, etc." class="w-full px-3 py-2 rounded-xl border border-input bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 resize-none"></textarea>
              </div>
            </div>

            <div class="p-4 border-t border-border bg-muted/10 flex items-center justify-between gap-3 shrink-0">
              <div>
                @if (estudianteSeleccionadoReprogramar()?.esReprogramado) {
                  <button type="button" (click)="revertirReprogramacion()" [disabled]="guardandoReprogramacion()" class="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors">
                    Revertir reprogramación
                  </button>
                }
              </div>
              <div class="flex items-center gap-2">
                <button type="button" (click)="cerrarModalReprogramar()" [disabled]="guardandoReprogramacion()" class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50">
                  Cancelar
                </button>
                <button type="button" (click)="guardarReprogramacion()" [disabled]="guardandoReprogramacion() || !reprogramacionCodigoEstudiante() || reprogramacionNota100() === null" class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black cursor-pointer shadow-xs disabled:opacity-50 flex items-center gap-1.5 transition-colors">
                  @if (guardandoReprogramacion()) {
                    <i class="pi pi-spin pi-spinner text-xs"></i> Guardando...
                  } @else {
                    <i class="pi pi-check text-xs"></i> {{ (estudianteSeleccionadoReprogramar()?.nota60 === null && !estudianteSeleccionadoReprogramar()?.esReprogramado) ? 'Guardar Calificación' : 'Guardar Calificación Reprogramada' }}
                  }
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: SINCRONIZACIÓN DE NOTAS CON SEA -->
      @if (dialogSincronizarSea()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-sky-300 rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div class="p-5 border-b border-border bg-sky-500/5 flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0 border border-sky-300">
                  <i class="pi pi-cloud-upload text-lg"></i>
                </div>
                <div>
                  <p class="text-[10px] font-black uppercase tracking-widest text-sky-700">Integración Institucional · Actas SISA/SEA</p>
                  <h3 class="text-base font-black text-foreground">Sincronización de Calificaciones Teóricas</h3>
                  @if (reporteSincronizacion(); as rep) {
                    <p class="text-xs text-muted-foreground">{{ rep.materiaCodigo }} · {{ rep.materiaNombre }} ({{ rep.grupo }}) · {{ rep.modalidad }}</p>
                  }
                </div>
              </div>
              <button type="button" (click)="cerrarModalSincronizarSea()" [disabled]="enviandoSincronizacion()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50">
                <i class="pi pi-times text-sm"></i>
              </button>
            </div>

            <!-- Contenido / Tabla de notas -->
            <div class="p-5 overflow-y-auto space-y-4">
              @if (cargandoSincronizacion()) {
                <div class="py-12 flex flex-col items-center justify-center text-muted-foreground gap-3">
                  <i class="pi pi-spin pi-spinner text-3xl text-sky-600"></i>
                  <span class="text-xs font-semibold">Consolidando calificaciones sobre 100 puntos y nómina oficial...</span>
                </div>
              } @else {
                @if (reporteSincronizacion(); as rep) {
                <!-- Tarjeta resumen -->
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p class="text-[10px] uppercase font-bold text-muted-foreground">Total Estudiantes</p>
                    <p class="text-xl font-black text-slate-800">{{ rep.totalEstudiantes }}</p>
                  </div>
                  <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <p class="text-[10px] uppercase font-bold text-emerald-700">Registrados con éxito (SEA)</p>
                    <p class="text-xl font-black text-emerald-800">{{ rep.totalExitosos }}</p>
                  </div>
                  <div class="p-3 rounded-xl bg-rose-50 border border-rose-200">
                    <p class="text-[10px] uppercase font-bold text-rose-700">Pendientes / Observados</p>
                    <p class="text-xl font-black text-rose-800">{{ rep.totalFallidos }}</p>
                  </div>
                </div>

                <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs">
                  <div class="flex items-center gap-2">
                    <i class="pi pi-info-circle text-sky-700"></i>
                    <span class="font-bold">Regla Oficial de Calificación Teórica:</span>
                  </div>
                  <p class="mt-1 text-[11px] text-sky-800">
                    Todas las evaluaciones teóricas se transmiten en escala de <strong>0 a 100 puntos</strong>. Los estudiantes ausentes o sin evaluación registrada se transmiten con nota <strong>0</strong>. Si un estudiante rindió examen oral reprogramado, se envía su nota oral oficial.
                  </p>
                </div>

                <!-- Tabla de estudiantes -->
                <div class="border border-border rounded-xl overflow-hidden">
                  <table class="w-full text-xs text-left">
                    <thead class="bg-muted/50 border-b border-border text-[11px] uppercase font-extrabold text-muted-foreground">
                      <tr>
                        <th class="p-2.5">Cód. Matrícula</th>
                        <th class="p-2.5">Estudiante</th>
                        <th class="p-2.5 text-center">Nota / 100</th>
                        <th class="p-2.5">Detalle / Modalidad</th>
                        <th class="p-2.5 text-center">Estado SEA</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border">
                      @for (est of rep.estudiantes; track est.codigoEstudiante) {
                        <tr class="hover:bg-muted/20">
                          <td class="p-2.5 font-mono font-bold">{{ est.codigoEstudiante }}</td>
                          <td class="p-2.5 font-medium">{{ est.nombreCompleto }}</td>
                          <td class="p-2.5 text-center">
                            <span class="px-2 py-0.5 rounded-full font-black text-xs"
                                  [class.bg-emerald-100]="est.score >= 51"
                                  [class.text-emerald-800]="est.score >= 51"
                                  [class.bg-rose-100]="est.score < 51"
                                  [class.text-rose-800]="est.score < 51">
                              {{ est.score }} pts
                            </span>
                          </td>
                          <td class="p-2.5 text-[11px] text-muted-foreground">
                            @if (est.esReprogramado) {
                              <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px] mr-1">Oral Reprog.</span>
                            }
                            {{ est.observacion || '—' }}
                          </td>
                          <td class="p-2.5 text-center">
                            @if (est.completado === true) {
                              <span class="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                                <i class="pi pi-check-circle"></i> Sincronizado
                              </span>
                            } @else if (est.completado === false) {
                              <span class="inline-flex items-center gap-1 text-rose-700 font-bold text-[11px]">
                                <i class="pi pi-times-circle"></i> Rechazado
                              </span>
                            } @else {
                              <span class="text-muted-foreground/60 text-[10px]">Listo para envío</span>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                }
              }
            </div>

            <div class="p-4 border-t border-border bg-muted/10 flex items-center justify-between gap-3 shrink-0">
              <button type="button" (click)="cerrarModalSincronizarSea()" [disabled]="enviandoSincronizacion()" class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50">
                Cerrar
              </button>
              <button type="button" (click)="ejecutarSincronizacionSea()" [disabled]="cargandoSincronizacion() || enviandoSincronizacion() || !reporteSincronizacion()" class="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black cursor-pointer shadow-xs disabled:opacity-50 flex items-center gap-1.5 transition-colors">
                @if (enviandoSincronizacion()) {
                  <i class="pi pi-spin pi-spinner text-xs"></i> Transmitiendo al SEA...
                } @else {
                  <i class="pi pi-cloud-upload text-xs"></i> Confirmar y Enviar al SEA
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: RECALIFICACIÓN OMR -->
      @if (dialogRecalificarOmr()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-indigo-200 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4">
              <div>
                <p class="text-[10px] font-black uppercase tracking-widest text-indigo-700">Proceso extraordinario</p>
                <h3 class="text-lg font-black text-foreground">Volver a calificar (Recalificación OMR)</h3>
                <p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaRecalificar()?.codigo }} · {{ evaluacionSeleccionadaRecalificar()?.materia }} · {{ evaluacionSeleccionadaRecalificar()?.grupo }}</p>
              </div>
              <button type="button" (click)="cerrarModalRecalificar()" [disabled]="guardandoRecalificarOmr()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 space-y-4">
              <div class="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-2">
                <div class="font-bold flex items-center gap-1.5 text-indigo-900">
                  <i class="pi pi-info-circle text-indigo-700"></i>
                  Recalibración de calificaciones existentes
                </div>
                <p class="text-[11px] text-indigo-900/90 leading-relaxed">
                  Esta acción volverá a calcular las notas de todas las cartillas procesadas utilizando la clave oficial vigente y las excepciones registradas (preguntas anuladas o claves corregidas).
                </p>
                <p class="text-[11px] font-semibold text-indigo-950">
                  Su usuario y la fecha quedarán registrados en la bitácora oficial de auditoría.
                </p>
              </div>

              <label class="block text-xs font-black text-foreground">
                Motivo de la recalificación <span class="text-rose-600">*</span>
                <textarea [ngModel]="motivoRecalificarOmr()" (ngModelChange)="motivoRecalificarOmr.set($event)" rows="3" maxlength="500" placeholder="Ej. Actualización de clave oficial por corrección docente, anulación de reactivo..." class="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500" [disabled]="guardandoRecalificarOmr()"></textarea>
              </label>
            </div>
            <div class="p-4 border-t border-border flex justify-end gap-2">
              <button type="button" (click)="cerrarModalRecalificar()" [disabled]="guardandoRecalificarOmr()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" (click)="confirmarRecalificar()" [disabled]="guardandoRecalificarOmr() || motivoRecalificarOmr().trim().length < 5" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer disabled:opacity-50">
                <i class="pi mr-1.5" [class.pi-spin]="guardandoRecalificarOmr()" [class.pi-spinner]="guardandoRecalificarOmr()" [class.pi-sync]="!guardandoRecalificarOmr()"></i>
                {{ guardandoRecalificarOmr() ? 'Recalificando...' : 'Confirmar Recalificación' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: CORREGIR CLAVE OFICIAL DOCENTE -->
      @if (dialogEditarClaveOmr()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-[70] animate-fade-in">
          <div class="bg-card border border-indigo-200 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4">
              <div>
                <p class="text-[10px] font-black uppercase tracking-widest text-indigo-700">Corrección de clave de respuestas</p>
                <h3 class="text-lg font-black text-foreground">Editar respuesta correcta oficial</h3>
                <p class="text-xs text-muted-foreground">Corrija el inciso oficial ante error docente. Se recalcularán las notas automáticamente.</p>
              </div>
              <button type="button" (click)="cerrarEdicionClave()" [disabled]="guardandoEdicionClaveOmr()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 space-y-4">
              @if (preguntaSeleccionadaClaveOmr(); as sel) {
                <div class="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs text-indigo-950 flex items-center justify-between">
                  <div>
                    <span class="font-extrabold uppercase">Variante {{ sel.variante }} · Pregunta {{ sel.numeroPregunta }}</span>
                    <p class="text-[11px] text-muted-foreground mt-0.5">Clave docente actual: <strong class="text-indigo-900 font-mono text-sm">{{ sel.claveActual || '—' }}</strong></p>
                  </div>
                  <span class="px-2 py-1 rounded-md bg-indigo-100 text-indigo-800 font-bold text-[10px]">Docente</span>
                </div>

                <div>
                  <label class="block text-xs font-black text-foreground mb-2">Seleccione la nueva clave oficial correcta:</label>
                  <div class="flex items-center gap-2">
                    @for (inciso of ['A', 'B', 'C', 'D', 'E']; track inciso) {
                      <button type="button"
                              (click)="nuevaClaveOmr.set(inciso)"
                              class="w-11 h-11 rounded-xl font-mono font-black text-base border cursor-pointer transition-all flex items-center justify-center shadow-2xs"
                              [class.bg-indigo-600]="nuevaClaveOmr() === inciso"
                              [class.text-white]="nuevaClaveOmr() === inciso"
                              [class.border-indigo-600]="nuevaClaveOmr() === inciso"
                              [class.scale-105]="nuevaClaveOmr() === inciso"
                              [class.bg-white]="nuevaClaveOmr() !== inciso"
                              [class.text-foreground]="nuevaClaveOmr() !== inciso"
                              [class.border-border]="nuevaClaveOmr() !== inciso"
                              [class.hover:border-indigo-300]="nuevaClaveOmr() !== inciso">
                        {{ inciso }}
                      </button>
                    }
                  </div>
                </div>

                @if (cargandoVariantesVinculadasClave()) {
                  <div class="py-2 text-center text-xs text-muted-foreground">
                    <i class="pi pi-spin pi-spinner mr-1"></i> Buscando variantes vinculadas...
                  </div>
                } @else if (variantesVinculadasClave().length > 0) {
                  <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs text-indigo-950 space-y-2">
                    <div class="font-bold flex items-center gap-1.5 text-indigo-900">
                      <i class="pi pi-link text-indigo-700"></i>
                      Variantes vinculadas detectadas (mismo reactivo de banco):
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      @for (v of variantesVinculadasClave(); track v.letraVariante) {
                        <span class="px-2 py-0.5 rounded bg-white border border-indigo-200 font-mono font-bold text-[10px] text-indigo-900">
                          Variante {{ v.letraVariante }} · Pregunta {{ v.numeroPregunta }} (Clave: {{ v.claveActual || '—' }})
                        </span>
                      }
                    </div>
                    <label class="flex items-center gap-2 cursor-pointer font-bold text-indigo-950 pt-1">
                      <input type="checkbox" [ngModel]="propagarClaveOmr()" (ngModelChange)="propagarClaveOmr.set($event)" class="rounded text-indigo-600 h-4 w-4" />
                      <span>Propagar nueva clave a las demás variantes vinculadas</span>
                    </label>
                  </div>
                }

                <label class="block text-xs font-black text-foreground">
                  Motivo de la corrección <span class="text-rose-600">*</span>
                  <textarea [ngModel]="motivoEdicionClaveOmr()" (ngModelChange)="motivoEdicionClaveOmr.set($event)" rows="3" maxlength="500" placeholder="Ej. Error en cartilla docente, opción correcta verificada con la cátedra..." class="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-indigo-500" [disabled]="guardandoEdicionClaveOmr()"></textarea>
                </label>
                <p class="text-[10px] text-muted-foreground">La bitácora registrará el usuario, la clave anterior y la nueva, junto con la IP y fecha.</p>
              }
            </div>
            <div class="p-4 border-t border-border flex justify-end gap-2">
              <button type="button" (click)="cerrarEdicionClave()" [disabled]="guardandoEdicionClaveOmr()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" (click)="confirmarEdicionClave()" [disabled]="guardandoEdicionClaveOmr() || !nuevaClaveOmr() || motivoEdicionClaveOmr().trim().length < 5" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer disabled:opacity-50">
                <i class="pi mr-1.5" [class.pi-spin]="guardandoEdicionClaveOmr()" [class.pi-spinner]="guardandoEdicionClaveOmr()" [class.pi-check]="!guardandoEdicionClaveOmr()"></i>
                {{ guardandoEdicionClaveOmr() ? 'Guardando...' : 'Guardar y Recalcular' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: ANULACIÓN INDIVIDUAL DE EXAMEN DE ESTUDIANTE -->
      @if (dialogAnularExamenEstudiante()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-[75] animate-fade-in">
          <div class="bg-card border border-rose-200 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4">
              <div>
                <p class="text-[10px] font-black uppercase tracking-widest text-rose-700">Estado de examen individual</p>
                <h3 class="text-lg font-black text-foreground">{{ estudianteSeleccionadoAnulacion()?.anulado ? 'Restaurar examen' : 'Anular examen' }}</h3>
                <p class="text-xs text-muted-foreground">{{ estudianteSeleccionadoAnulacion()?.codigo }} · {{ estudianteSeleccionadoAnulacion()?.nombre || 'Estudiante' }}</p>
              </div>
              <button type="button" (click)="cerrarAnulacionExamenEstudiante()" [disabled]="guardandoAnulacionExamenEstudiante()" class="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 space-y-4">
              @if (estudianteSeleccionadoAnulacion()?.anulado) {
                <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950 space-y-1">
                  <div class="font-bold flex items-center gap-1.5 text-emerald-900">
                    <i class="pi pi-refresh text-emerald-700"></i>
                    Restauración de examen
                  </div>
                  <p class="text-[11px] text-emerald-900/90 leading-relaxed">
                    El examen volverá a ser evaluado con los marcajes leídos y el patrón oficial, restaurando su nota real.
                  </p>
                </div>
              } @else {
                <div class="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs text-rose-950 space-y-1">
                  <div class="font-bold flex items-center gap-1.5 text-rose-900">
                    <i class="pi pi-ban text-rose-700"></i>
                    Anulación de examen
                  </div>
                  <p class="text-[11px] text-rose-900/90 leading-relaxed">
                    El examen quedará en estado <strong>ANULADO</strong> con nota <strong>0/60</strong>. Las respuestas se mantendrán registradas para efectos de auditoría.
                  </p>
                </div>

                <label class="block text-xs font-black text-foreground">
                  Motivo de anulación <span class="text-rose-600">*</span>
                  <textarea [ngModel]="motivoAnulacionExamenEstudiante()" (ngModelChange)="motivoAnulacionExamenEstudiante.set($event)" rows="3" maxlength="500" placeholder="Ej. Intento de suplantación, cartilla adulterada, plagio comprobado..." class="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-rose-500" [disabled]="guardandoAnulacionExamenEstudiante()"></textarea>
                </label>
              }
            </div>
            <div class="p-4 border-t border-border flex justify-end gap-2">
              <button type="button" (click)="cerrarAnulacionExamenEstudiante()" [disabled]="guardandoAnulacionExamenEstudiante()" class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground cursor-pointer disabled:opacity-50">
                Cancelar
              </button>
              <button type="button"
                      (click)="confirmarAnulacionExamenEstudiante()"
                      [disabled]="guardandoAnulacionExamenEstudiante() || (!estudianteSeleccionadoAnulacion()?.anulado && motivoAnulacionExamenEstudiante().trim().length < 5)"
                      class="px-4 py-2 rounded-xl text-white text-xs font-black cursor-pointer disabled:opacity-50"
                      [class.bg-rose-600]="!estudianteSeleccionadoAnulacion()?.anulado"
                      [class.hover:bg-rose-700]="!estudianteSeleccionadoAnulacion()?.anulado"
                      [class.bg-emerald-600]="estudianteSeleccionadoAnulacion()?.anulado"
                      [class.hover:bg-emerald-700]="estudianteSeleccionadoAnulacion()?.anulado">
                <i class="pi mr-1.5" [class.pi-spin]="guardandoAnulacionExamenEstudiante()" [class.pi-spinner]="guardandoAnulacionExamenEstudiante()" [class.pi-check]="!guardandoAnulacionExamenEstudiante()"></i>
                {{ guardandoAnulacionExamenEstudiante() ? 'Guardando...' : (estudianteSeleccionadoAnulacion()?.anulado ? 'Confirmar Restauración' : 'Confirmar Anulación') }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: RESULTADOS DEL EXAMEN VIRTUAL -->
      @if (dialogResultadosVirtuales()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-cyan-200 rounded-2xl max-w-6xl w-full max-h-[90vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0"><div><p class="text-[10px] font-black uppercase tracking-widest text-cyan-700">Evaluación virtual concluida</p><h3 class="text-lg font-black text-foreground">Resultados y respuestas marcadas</h3><p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaResultados()?.codigo }} · calificación automática al cierre de la sala</p></div><button (click)="cerrarResultadosVirtuales()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button></div>
            <div class="p-5 overflow-y-auto">
              @if (cargandoResultadosVirtuales()) { <div class="py-12 text-center text-xs font-bold text-muted-foreground"><i class="pi pi-spin pi-spinner text-xl text-cyan-700"></i><p class="mt-2">Cargando respuestas y calificaciones...</p></div> }
              @else if (resultadosVirtuales().length === 0) { <div class="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-5 text-xs text-amber-900">Todavía no existen resultados para esta sala.</div> }
              @else { <div class="space-y-3">@for (resultado of resultadosVirtuales(); track resultado.intentoId) {<article class="rounded-xl border border-border bg-muted/20 p-4"><div class="flex flex-wrap items-center justify-between gap-3"><div><strong class="text-sm text-foreground">{{ resultado.codigoEstudiante }} · {{ resultado.nombreEstudiante }}</strong><p class="mt-1 text-[10px] font-black uppercase text-cyan-700">Variante {{ resultado.letraVariante || '—' }} · {{ resultado.estado }}</p></div><div class="flex gap-4 text-xs"><span><small class="block text-[10px] text-muted-foreground">Aciertos</small><b>{{ resultado.aciertos ?? 0 }}/30</b></span><span><small class="block text-[10px] text-muted-foreground">Nota /30</small><b>{{ resultado.notaSobre30 || '0.00' }}</b></span><span><small class="block text-[10px] text-muted-foreground">Nota /100</small><b>{{ resultado.notaSobre100 || '0.00' }}</b></span></div></div><div class="mt-3 flex flex-wrap gap-1.5">@for (respuesta of resultado.respuestas; track respuesta.numeroPregunta) {<span class="rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-1 text-[10px] font-black text-cyan-900">{{ respuesta.numeroPregunta }}: {{ respuesta.respuesta }}</span>} @if (!resultado.respuestas.length) {<span class="text-[11px] text-muted-foreground">Sin respuestas marcadas</span>}</div></article>}</div> }
            </div>
            <div class="p-4 border-t border-border flex flex-wrap items-center justify-between gap-3 shrink-0">
              <button (click)="exportarResultadosVirtualesExcel()" [disabled]="!resultadosVirtuales().length" class="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition">
                <i class="pi pi-file-excel"></i>
                <span>Exportar calificaciones (.xlsx)</span>
              </button>
              <button (click)="cerrarResultadosVirtuales()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: CARGA DE NOTAS DEL DOCENTE PARA SIN CARTILLA -->
      @if (dialogNotasDocente()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-amber-200 rounded-2xl max-w-5xl w-full max-h-[90vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border flex items-start justify-between gap-4 shrink-0">
              <div>
                <p class="text-[10px] font-black uppercase tracking-widest text-amber-700">Examen presencial sin cartilla</p>
                <h3 class="text-lg font-black text-foreground">{{ puedeEditarNotasDocente(evaluacionSeleccionadaNotasDocente()) ? 'Carga de notas por estudiante' : 'Reporte de notas registradas' }}</h3>
                <p class="text-xs text-muted-foreground">{{ evaluacionSeleccionadaNotasDocente()?.codigo }} · {{ evaluacionSeleccionadaNotasDocente()?.materia }} · {{ evaluacionSeleccionadaNotasDocente()?.grupo }}</p>
              </div>
              <div class="flex items-center gap-2">
                @if (puedeRegistrarReprogramacion()) {
                  <button type="button"
                          (click)="abrirModalReprogramarNuevaDocente()"
                          class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors">
                    <i class="pi pi-calendar-plus text-xs"></i>
                    <span>+ Registrar examen reprogramado</span>
                  </button>
                }
                <button (click)="cerrarNotasDocente()" class="text-muted-foreground hover:text-foreground cursor-pointer"><i class="pi pi-times"></i></button>
              </div>
            </div>
            <div class="p-5 overflow-y-auto space-y-4">
              <div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <i class="pi pi-info-circle mr-1.5"></i>
                  {{ puedeEditarNotasDocente(evaluacionSeleccionadaNotasDocente()) ? 'Registre la nota sobre 60 de cada estudiante de la nómina oficial. Al guardar todas las notas, la evaluación pasará a Calificado.' : 'Las notas se calcularon y guardaron tomando como fuente la nómina oficial de los servicios institucionales.' }}
                </div>
                @if (totalReprogramadosDocente() > 0) {
                  <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-amber-200 text-amber-950 border border-amber-300">
                    <i class="pi pi-calendar-clock text-xs"></i> {{ totalReprogramadosDocente() }} reprogramado(s)
                  </span>
                }
              </div>
              @if (cargandoNotasDocente()) {
                <div class="py-12 text-center text-xs font-bold text-muted-foreground"><i class="pi pi-spin pi-spinner text-xl text-amber-700"></i><p class="mt-2">Consultando nómina oficial y notas...</p></div>
              } @else if (notasDocente().length === 0) {
                <div class="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-5 text-xs text-amber-900">No se pudo obtener la nómina oficial del grupo.</div>
              } @else {
                <div class="border border-border rounded-xl overflow-hidden">
                  <div class="grid gap-3 bg-muted/60 px-4 py-3 text-[10px] font-black uppercase text-muted-foreground items-center"
                       [class.grid-cols-[45px_1fr_120px_120px_110px]]="puedeRegistrarReprogramacion()"
                       [class.grid-cols-[55px_1fr_150px_150px]]="!puedeRegistrarReprogramacion()">
                    <span>N°</span>
                    <span>Estudiante</span>
                    <span>Nota /60</span>
                    <span>Nota /100</span>
                    @if (puedeRegistrarReprogramacion()) {
                      <span class="text-right">Acción</span>
                    }
                  </div>
                  <div class="divide-y divide-border">
                    @for (nota of notasDocente(); track nota.codigoEstudiante; let idx = $index) {
                      <div class="grid gap-3 px-4 py-3 items-center text-xs"
                           [class.grid-cols-[45px_1fr_120px_120px_110px]]="puedeRegistrarReprogramacion()"
                           [class.grid-cols-[55px_1fr_150px_150px]]="!puedeRegistrarReprogramacion()">
                        <span class="font-mono text-muted-foreground">{{ idx + 1 }}</span>
                        <span>
                          <strong class="block">{{ nota.codigoEstudiante }}</strong>
                          <span class="text-[10px] text-muted-foreground uppercase block">{{ nota.estudianteNombreCompleto }}</span>
                          @if (nota.esReprogramado) {
                            <span class="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-200" [title]="'Examen reprogramado: ' + (nota.fechaExamenReprogramado || '') + '\nMotivo: ' + (nota.motivoReprogramacion || '') + (nota.comprobanteReprogramacion ? '\nComprobante: ' + nota.comprobanteReprogramacion : '')">
                              <i class="pi pi-comments text-[8px]"></i> Reprogramado: {{ nota.fechaExamenReprogramado }}
                            </span>
                          }
                        </span>
                        <input type="number" min="0" max="60" step="0.01" [value]="nota.notaSobre60 ?? ''" (input)="editarNotaDocente(nota.codigoEstudiante, $any($event.target).value)" [disabled]="!puedeEditarNotasDocente(evaluacionSeleccionadaNotasDocente()) || guardandoNotasDocente()" class="rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs font-black text-foreground outline-none focus:border-amber-500 disabled:bg-muted disabled:cursor-not-allowed" placeholder="0–60" />
                        <span class="rounded-lg bg-emerald-50 px-3 py-2 font-mono text-xs font-black text-emerald-800">{{ nota.notaSobre100 ?? '—' }}</span>
                        @if (puedeRegistrarReprogramacion()) {
                          <div class="flex items-center justify-end">
                            <button type="button"
                                    (click)="abrirModalReprogramarDocente(nota)"
                                    class="px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-bold cursor-pointer transition-colors shadow-2xs flex items-center gap-1"
                                    [title]="nota.esReprogramado ? 'Editar calificación por reprogramación' : 'Registrar nota por examen reprogramado'">
                              <i class="pi pi-file-edit text-xs"></i>
                              <span>{{ nota.esReprogramado ? 'Editar' : 'Reprog.' }}</span>
                            </button>
                          </div>
                        }
                      </div>
                    }
                  </div>
                </div>
              }
            </div>
            <div class="p-4 border-t border-border flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span class="text-[10px] text-muted-foreground">{{ notasDocenteConCarga() }} de {{ notasDocente().length }} notas registradas</span>
              <div class="flex gap-2">
                <button (click)="imprimirReporteNotasDocente()" [disabled]="!notasDocenteCompletas()" [title]="notasDocenteCompletas() ? 'Imprimir reporte de notas' : 'Complete todas las notas para imprimir'" class="px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-800 text-xs font-black cursor-pointer disabled:opacity-40"><i class="pi pi-print mr-1"></i> Imprimir reporte</button>
                <button (click)="cerrarNotasDocente()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black cursor-pointer">Cerrar</button>
                @if (puedeEditarNotasDocente(evaluacionSeleccionadaNotasDocente())) {
                  <button (click)="guardarNotasDocente()" [disabled]="!notasDocenteCompletas() || guardandoNotasDocente()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"><i class="pi" [class.pi-spin]="guardandoNotasDocente()" [class.pi-spinner]="guardandoNotasDocente()" [class.pi-check]="!guardandoNotasDocente()"></i> {{ guardandoNotasDocente() ? 'Guardando...' : 'Guardar y calificar' }}</button>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- MODAL CONCILIACIÓN DE PAGOS EN DEVOLUCIÓN (PAGOS DE ÚLTIMO MOMENTO) -->
      @if (dialogConciliacionDevolucion()) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl w-full max-w-3xl shadow-2xl p-5 space-y-4 animate-scale-in">
            <div class="flex items-center justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center text-lg font-bold">
                  <i class="pi pi-check-square"></i>
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="text-sm font-black text-foreground">Conciliación de Pagos y Control de Quienes Rindieron</h3>
                    @if (esEntornoLocal) {
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[9px] font-black uppercase tracking-wide">
                        <i class="pi pi-bolt text-[8px]"></i> Simulación Local
                      </span>
                    }
                  </div>
                  <p class="text-xs text-muted-foreground">Control de cancelaciones de colegiatura de último momento</p>
                </div>
              </div>
              <button (click)="cerrarModalConciliacion()" class="text-muted-foreground hover:text-foreground text-sm cursor-pointer p-1">
                <i class="pi pi-times"></i>
              </button>
            </div>

            @if (conciliacionDevolucionActual()?.estudiantesRegularizados && conciliacionDevolucionActual()!.estudiantesRegularizados.length > 0) {
              <div class="p-3 bg-amber-500/10 border border-amber-300 dark:border-amber-700 rounded-xl space-y-1.5 text-xs">
                <p class="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <i class="pi pi-info-circle text-amber-700"></i>
                  Se detectaron {{ conciliacionDevolucionActual()!.estudiantesRegularizados.length }} estudiante(s) que regularizaron pagos en caja durante la evaluación:
                </p>
                <p class="text-[11px] text-amber-800 dark:text-amber-300">
                  Compara con la <strong>lista física tachada con [X] devuelta por el docente</strong> y marca únicamente a los estudiantes que alcanzaron a rendir la prueba.
                </p>
              </div>

              <div class="flex items-center justify-between text-xs px-1">
                <span class="text-muted-foreground font-medium text-[11px]">Estudiantes regularizados en caja:</span>
                <div class="flex items-center gap-2 text-[11px]">
                  <button (click)="seleccionarTodosRegularizados(true)" class="text-teal-700 hover:underline font-bold cursor-pointer">Marcar todos</button>
                  <span class="text-muted-foreground">·</span>
                  <button (click)="seleccionarTodosRegularizados(false)" class="text-slate-500 hover:underline font-bold cursor-pointer">Desmarcar todos</button>
                </div>
              </div>

              <!-- Tabla de Regularizados con Checkbox de Rindió Examen -->
              <div class="overflow-x-auto rounded-xl border border-border">
                <table class="w-full text-xs text-left">
                  <thead class="bg-muted font-black text-muted-foreground uppercase text-[10px]">
                    <tr>
                      <th class="p-2.5">Código SEA</th>
                      <th class="p-2.5">Estudiante</th>
                      <th class="p-2.5 text-center">Cuotas al Entregar</th>
                      <th class="p-2.5 text-center">Cuotas Actuales</th>
                      <th class="p-2.5 text-center">¿Rindió Examen? (Docente [X])</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    @for (est of conciliacionDevolucionActual()?.estudiantesRegularizados; track est.studentCode) {
                      <tr class="hover:bg-muted/30">
                        <td class="p-2.5 font-mono font-bold">{{ est.studentCode }}</td>
                        <td class="p-2.5 font-bold text-foreground">{{ est.fullName }}</td>
                        <td class="p-2.5 text-center">
                          <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                            {{ est.cuotasPrevias }} / 5 (Inhabilitado)
                          </span>
                        </td>
                        <td class="p-2.5 text-center">
                          <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                            {{ est.cuotasActuales }} / 5 (Habilitado)
                          </span>
                        </td>
                        <td class="p-2.5 text-center">
                          <label class="inline-flex items-center gap-1.5 cursor-pointer px-2.5 py-1 rounded-lg border transition-all select-none"
                                 [class]="esEstudianteRindio(est.studentCode) ? 'bg-teal-50 border-teal-300 text-teal-800' : 'bg-slate-50 border-slate-200 text-slate-500'">
                            <input
                              type="checkbox"
                              [checked]="esEstudianteRindio(est.studentCode)"
                              (change)="toggleEstudianteRindio(est.studentCode)"
                              class="h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500 cursor-pointer" />
                            <span class="text-[11px] font-black">
                              {{ esEstudianteRindio(est.studentCode) ? 'Rindió examen [ X ]' : 'No rindió' }}
                            </span>
                          </label>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <!-- Estado sin regularizaciones -->
              <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 text-center space-y-2">
                <i class="pi pi-check-circle text-emerald-600 text-2xl"></i>
                <h4 class="font-bold text-emerald-950 text-sm">Sin Pagos de Último Momento Registrados</h4>
                <p class="text-xs text-emerald-800 max-w-md mx-auto">
                  La nómina de pagos en SEA se mantiene idéntica a la que se registró al momento de la entrega al docente.
                  No se detectaron nuevas cancelaciones de colegiatura durante el examen.
                </p>
                <div class="pt-2 text-[11px] text-muted-foreground">
                  Habilitados iniciales: <strong>{{ conciliacionDevolucionActual()?.totalHabilitadosInicial || 0 }}</strong> · Habilitados actuales: <strong>{{ conciliacionDevolucionActual()?.totalHabilitadosActual || 0 }}</strong>
                </div>
              </div>
            }

            <!-- Acciones -->
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div>
                @if (conciliacionDevolucionActual()?.estudiantesRegularizados && conciliacionDevolucionActual()!.estudiantesRegularizados.length > 0) {
                  <button
                    (click)="reimprimirListaActualizada()"
                    class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs flex items-center gap-2 shadow-xs cursor-pointer">
                    <i class="pi pi-print"></i>
                    <span>Imprimir Lista de Habilitados Actualizada</span>
                  </button>
                }
              </div>

              <div class="flex items-center gap-2">
                <button
                  (click)="cerrarModalConciliacion()"
                  class="px-4 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer">
                  Cerrar
                </button>
                <button
                  (click)="confirmarDevolucionConRegularizados()"
                  class="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-black text-xs flex items-center gap-2 shadow-xs cursor-pointer">
                  <i class="pi pi-check"></i>
                  <span>{{ evaluacionParaDevolucion()?.etapa === 'Devuelto' ? 'Guardar Cambios de Conciliación' : 'Confirmar Devolución del Examen' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- MODAL PREVISUALIZACIÓN PLANILLA DE ENTREGA DOCENTE (OFICIO 8.5x13) -->
      @if (previewListaEntrega(); as prev) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl w-full max-w-4xl shadow-2xl p-5 space-y-4 animate-scale-in">
            <!-- Header Modal -->
            <div class="flex items-center justify-between border-b border-border pb-3">
              <div class="flex items-center gap-2.5">
                <div class="h-9 w-9 rounded-xl flex items-center justify-center text-lg font-bold"
                  [class]="prev.esActaRegularizaciones ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'">
                  <i [class]="prev.esActaRegularizaciones ? 'pi pi-file-check' : 'pi pi-list-check'"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">{{ prev.titulo || 'Planilla Oficial de Entrega Docente (Hoja Oficio 8.5" x 13")' }}</h3>
                  <p class="text-xs text-muted-foreground">{{ prev.subtitulo || 'Control de habilitación de estudiantes por pago de colegiatura' }}</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                @if (prev.esActaRegularizaciones) {
                  <span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-xs">
                    {{ prev.totalRegularizados ?? prev.totalHabilitados }} Regularizados en Caja
                  </span>
                } @else {
                  <span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs">
                    {{ prev.totalHabilitados }} Habilitados
                  </span>
                  <span class="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold text-xs">
                    {{ prev.totalNoHabilitados }} No Habilitados
                  </span>
                }
                <button
                  (click)="cerrarPreviewListaEntrega()"
                  class="h-8 w-8 rounded-lg hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer transition-colors">
                  <i class="pi pi-times text-sm"></i>
                </button>
              </div>
            </div>

            <!-- PDF Viewer Iframe -->
            <div class="relative w-full h-[68vh] bg-slate-100 rounded-xl overflow-hidden border border-border">
              <iframe
                [src]="prev.segura"
                title="Planilla de Entrega Docente"
                class="w-full h-full border-0">
              </iframe>
            </div>

            <!-- Actions Footer -->
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <p class="text-[11px] text-muted-foreground">
                <i class="pi pi-info-circle mr-1 text-teal-600"></i>
                Imprima esta planilla en hoja Folio/Oficio para entregar los exámenes solo a estudiantes habilitados.
              </p>
              <div class="flex items-center gap-2">
                <button
                  (click)="descargarPdfListaEntrega()"
                  class="px-3.5 py-2 rounded-xl border border-border text-xs font-bold text-foreground hover:bg-muted flex items-center gap-1.5 cursor-pointer">
                  <i class="pi pi-download"></i>
                  <span>Descargar PDF</span>
                </button>
                <button
                  (click)="imprimirIframeEntrega()"
                  class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs flex items-center gap-2 shadow-xs cursor-pointer">
                  <i class="pi pi-print"></i>
                  <span>Imprimir Planilla</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Modal: Diagnóstico y Reparación de Bancos Cifrados (Solo Admin) -->
      @if (dialogDiagnosticoBancos()) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden animate-scale-in my-4 max-h-[92vh] flex flex-col">
            <div class="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white p-4 flex items-center justify-between gap-3 shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300">
                  <i class="pi pi-wrench text-lg"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black tracking-tight">Diagnóstico de Bancos Cifrados (Solo Admin)</h3>
                  <p class="text-[11px] text-slate-300">Escaneo en solo lectura de bancos vigentes con posible error InvalidTag.</p>
                </div>
              </div>
              <button
                type="button"
                (click)="cerrarDiagnosticoBancos()"
                class="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors">
                <i class="pi pi-times text-xs"></i>
              </button>
            </div>

            <div class="p-4 sm:p-5 overflow-y-auto space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-3 bg-muted/50 border border-border rounded-xl p-3">
                <div class="flex flex-wrap items-center gap-3 text-xs">
                  @if (resultadoDiagnosticoBancos(); as diag) {
                    <span class="px-2.5 py-1 rounded-lg bg-card border border-border font-bold">
                      Escaneados: <strong class="font-mono">{{ diag.totalEscaneados }}</strong>
                    </span>
                    <span class="px-2.5 py-1 rounded-lg border font-bold"
                          [class]="diag.totalAfectados > 0 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-emerald-50 border-emerald-300 text-emerald-800'">
                      Afectados: <strong class="font-mono">{{ diag.totalAfectados }}</strong>
                    </span>
                    @if (diag.totalAfectados > 0) {
                      <span class="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold">
                        Recuperables: <strong class="font-mono">{{ diag.totalRecuperables }}</strong>
                      </span>
                    }
                  } @else {
                    <span class="text-muted-foreground font-medium">Presioná "Escanear ahora" para verificar los bancos vigentes.</span>
                  }
                </div>

                <button
                  type="button"
                  (click)="escanearBancosCifrado()"
                  [disabled]="cargandoDiagnosticoBancos() || reparandoDiagnosticoBancos()"
                  class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50">
                  <i class="pi" [class.pi-spin]="cargandoDiagnosticoBancos()" [class.pi-spinner]="cargandoDiagnosticoBancos()" [class.pi-search]="!cargandoDiagnosticoBancos()"></i>
                  <span>{{ cargandoDiagnosticoBancos() ? 'Escaneando...' : 'Escanear ahora' }}</span>
                </button>
              </div>

              @if (errorDiagnosticoBancos(); as errMsg) {
                <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  {{ errMsg }}
                </div>
              }

              @if (resultadoReparacionBancos(); as rep) {
                <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
                  <div class="font-black">
                    Reparación finalizada: {{ rep.reparados }} reparado(s), {{ rep.omitidos }} omitido(s).
                  </div>
                  @for (det of rep.detalles; track det) {
                    <div class="text-[11px] font-mono">• {{ det }}</div>
                  }
                  @for (err of rep.errores; track err) {
                    <div class="text-[11px] text-rose-700 font-bold">• {{ err }}</div>
                  }
                </div>
              }

              @if (resultadoDiagnosticoBancos(); as diag) {
                @if (diag.items.length === 0) {
                  <div class="p-6 text-center rounded-xl border border-emerald-200 bg-emerald-50/60 text-emerald-800 text-xs font-bold">
                    <i class="pi pi-check-circle text-lg block mb-1.5"></i>
                    No se detectaron bancos con error InvalidTag en programación vigente.
                  </div>
                } @else {
                  <div class="border border-border rounded-xl overflow-x-auto">
                    <table class="w-full text-xs text-left">
                      <thead class="bg-muted/70 text-[10px] uppercase font-black text-muted-foreground">
                        <tr>
                          <th class="p-2.5">Sede / Carrera</th>
                          <th class="p-2.5">Materia / Grupo</th>
                          <th class="p-2.5">Parcial / Fecha</th>
                          <th class="p-2.5">Estado</th>
                          <th class="p-2.5 text-center">Acción</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border">
                        @for (it of diag.items; track it.bancoId) {
                          <tr class="hover:bg-muted/30">
                            <td class="p-2.5">
                              <div class="font-black">{{ it.sedeCodigo }}</div>
                              <div class="text-[10px] text-muted-foreground">{{ it.carreraNombre }}</div>
                            </td>
                            <td class="p-2.5">
                              <div class="font-bold">{{ it.materiaCodigo }} · {{ it.materiaNombre }}</div>
                              <div class="text-[10px] font-mono text-muted-foreground">Grupo {{ it.grupo }}</div>
                              <div class="mt-1.5 rounded-lg border border-border bg-muted/40 p-2 text-[10px] space-y-0.5">
                                <div>
                                  <span class="font-black text-foreground">Rol actual:</span>
                                  {{ it.sedeCodigo || '—' }} · {{ it.carreraNombre || '—' }} · {{ it.materiaCodigo || '—' }} ({{ it.grupo || '—' }}) · {{ it.docenteRolActual || '—' }}
                                </div>
                                <div>
                                  <span class="font-black text-indigo-700 dark:text-indigo-300">Banco / Origen:</span>
                                  {{ it.sedeOrigen || '—' }} · {{ it.carreraOrigen || '—' }} · {{ it.materiaCodigoBanco || '—' }}@if (it.materiaNombreBanco) { ({{ it.materiaNombreBanco }}) } · {{ it.grupoBanco || '—' }} · {{ it.docenteBanco || '—' }}
                                </div>
                              </div>
                              @if (it.alertaCoincidencia) {
                                <div class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-bold">
                                  <i class="pi pi-exclamation-triangle text-[9px]"></i>
                                  <span>{{ it.alertaCoincidencia }}</span>
                                </div>
                              }
                            </td>
                            <td class="p-2.5">
                              <div class="font-bold">{{ it.tipoParcial }}</div>
                              <div class="text-[10px] font-mono text-muted-foreground">{{ it.fechaDisplay }}</div>
                            </td>
                            <td class="p-2.5">
                              <div class="font-bold">{{ it.estadoFlujo }}</div>
                              @if (it.estadoVerificacion) {
                                <div class="text-[10px] text-muted-foreground">Verif: {{ it.estadoVerificacion }}</div>
                              }
                            </td>
                            <td class="p-2.5 text-center">
                              @if (it.recuperable) {
                                <button
                                  type="button"
                                  (click)="repararBancoIndividual(it)"
                                  [disabled]="reparandoBancoId() === it.bancoId || cargandoDiagnosticoBancos()"
                                  class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                                  <i class="pi"
                                     [class.pi-spin]="reparandoBancoId() === it.bancoId"
                                     [class.pi-spinner]="reparandoBancoId() === it.bancoId"
                                     [class.pi-wrench]="reparandoBancoId() !== it.bancoId"></i>
                                  <span>{{ reparandoBancoId() === it.bancoId ? 'Reparando...' : 'Reparar' }}</span>
                                </button>
                              } @else {
                                <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-black">
                                  Requiere resubida
                                </span>
                              }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              }
            </div>

            <div class="p-4 border-t border-border bg-muted/30 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                (click)="cerrarDiagnosticoBancos()"
                class="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold cursor-pointer">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Modal: Consulta Ágil de Cuotas de Estudiante -->
      @if (dialogConsultaCuotas()) {
        <div class="fixed inset-0 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in overflow-y-auto">
          <div class="bg-card border border-border rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden animate-scale-in my-4 max-h-[94vh] flex flex-col">
            <!-- Header -->
            <div class="bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 text-white p-4 flex items-center justify-between gap-3 shadow-md shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
                  <i class="pi pi-credit-card text-lg"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black tracking-wide">Consulta Rápida de Cuotas y Habilitación</h3>
                  <p class="text-[11px] text-emerald-200/80">Verificación directa con SEA / Caja para Personal y Responsables de Evaluación</p>
                </div>
              </div>
              <button 
                (click)="cerrarModalConsultaCuotas()" 
                class="text-white/80 hover:text-white p-2 text-base rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                title="Cerrar modal">
                <i class="pi pi-times"></i>
              </button>
            </div>

            <!-- Body -->
            <div class="p-5 sm:p-6 overflow-y-auto max-h-[80vh] space-y-4 bg-muted/20">
              <!-- Barra de Búsqueda Rápida -->
              <div class="bg-card border border-border rounded-xl p-4 shadow-xs space-y-2">
                <label class="block text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                  Código o Matrícula del Estudiante
                </label>
                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div class="relative flex-1">
                    <i class="pi pi-id-card absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm"></i>
                    <input
                      type="text"
                      [ngModel]="codigoEstudianteBusquedaCuotas()"
                      (ngModelChange)="codigoEstudianteBusquedaCuotas.set($event)"
                      (keyup.enter)="consultarCuotasEstudiante()"
                      placeholder="Ingrese código de estudiante (ej. 1201421, 1201508)..."
                      class="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2.5 text-xs font-mono font-bold text-foreground outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                      [disabled]="cargandoConsultaCuotas()"
                      autofocus
                    />
                  </div>
                  <button
                    (click)="consultarCuotasEstudiante()"
                    [disabled]="cargandoConsultaCuotas() || !codigoEstudianteBusquedaCuotas().trim()"
                    class="bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 disabled:opacity-50 text-white font-bold text-xs py-2.5 px-5 rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all">
                    @if (cargandoConsultaCuotas()) {
                      <i class="pi pi-spin pi-spinner"></i>
                      <span>Consultando SEA...</span>
                    } @else {
                      <i class="pi pi-search"></i>
                      <span>Consultar Cuotas</span>
                    }
                  </button>
                  @if (codigoEstudianteBusquedaCuotas() || resultadoConsultaCuotas() || errorConsultaCuotas()) {
                    <button
                      (click)="limpiarConsultaCuotas()"
                      class="bg-muted hover:bg-muted/80 text-foreground font-semibold text-xs py-2.5 px-3 rounded-xl border border-border flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      title="Limpiar consulta">
                      <i class="pi pi-trash text-muted-foreground text-xs"></i>
                      <span>Limpiar</span>
                    </button>
                  }
                </div>
                <p class="text-[10px] text-muted-foreground flex items-center gap-1.5 pt-1">
                  <i class="pi pi-info-circle text-[10px] text-emerald-600"></i>
                  <span>Presione <strong>Enter</strong> para buscar directamente. El sistema verifica el grupo en SEA Gateway y consulta las cuotas actualizadas en caja.</span>
                </p>
              </div>

              <!-- Estado de Carga -->
              @if (cargandoConsultaCuotas()) {
                <div class="p-8 text-center bg-card border border-border rounded-xl space-y-3">
                  <i class="pi pi-spin pi-spinner text-3xl text-emerald-600"></i>
                  <p class="text-xs font-bold text-foreground">Consultando estado de cuotas en tiempo real...</p>
                  <p class="text-[11px] text-muted-foreground">Conectando con SEA Gateway y verificando grupos institucionales</p>
                </div>
              }

              <!-- Mensaje de Error -->
              @if (errorConsultaCuotas()) {
                <div class="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-3">
                  <i class="pi pi-exclamation-circle text-xl shrink-0 text-rose-600"></i>
                  <div>
                    <p class="font-bold">No se pudo obtener información del estudiante</p>
                    <p class="text-[11px] opacity-90 mt-0.5">{{ errorConsultaCuotas() }}</p>
                  </div>
                </div>
              }

              <!-- Resultado de Consulta -->
              @if (resultadoConsultaCuotas(); as res) {
                <!-- Datos del Estudiante -->
                <div class="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <div class="flex items-center gap-2">
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-foreground border border-border">
                          {{ res.codigoEstudiante }}
                        </span>
                        <h4 class="text-sm font-black text-foreground">{{ res.nombreCompleto }}</h4>
                      </div>
                      <p class="text-xs text-muted-foreground mt-1">
                        {{ res.carrera }} &bull; Sede: <strong class="text-foreground">{{ res.sede }}</strong>
                      </p>
                    </div>
                    <div class="flex items-center gap-2">
                      @if (res.origenDatos === 'GATEWAY_SEA_EN_VIVO' || res.origenDatos === 'EN_VIVO_SEA_GATEWAY') {
                        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                          <i class="pi pi-bolt text-[9px]"></i> Sincronizado en Vivo (SEA)
                        </span>
                      } @else {
                        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                          <i class="pi pi-database text-[9px]"></i> Snapshot Local Rol
                        </span>
                      }
                      <span class="text-[10px] text-muted-foreground">
                        {{ res.fechaConsulta }}
                      </span>
                    </div>
                  </div>

                  <!-- Destacado de Cuotas Canceladas -->
                  <div class="p-4 rounded-xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-transparent border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div class="space-y-1">
                      <p class="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                        Estado Actual de Pagos en Caja
                      </p>
                      <div class="flex items-baseline gap-2">
                        <span class="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                          Cuota {{ res.cuotasCanceladas }}
                        </span>
                        <span class="text-xs text-muted-foreground font-semibold">
                          ({{ res.cuotasCanceladas }} de {{ res.totalCuotas }} cuotas canceladas)
                        </span>
                      </div>
                      <p class="text-xs text-foreground font-medium">
                        {{ res.descripcionCuotas }}
                      </p>
                      @if (res.tieneAutorizacionFinanciera) {
                        <div class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-800 dark:text-sky-300 text-[11px] font-bold">
                          <i class="pi pi-verified text-xs"></i>
                          <span>Autorización Financiera Vigente: {{ res.autorizacionMotivo }} ({{ res.autorizacionVigencia }})</span>
                        </div>
                      }
                    </div>

                    <!-- Progreso visual de cuotas (ej. 1 al 5) -->
                    <div class="flex items-center gap-1.5 bg-background/80 p-2.5 rounded-xl border border-border">
                      @for (i of [1, 2, 3, 4, 5]; track i) {
                        <div class="flex flex-col items-center gap-1">
                          <div 
                            class="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-mono font-black transition-all"
                            [class.bg-emerald-600]="i <= res.cuotasCanceladas"
                            [class.text-white]="i <= res.cuotasCanceladas"
                            [class.bg-muted]="i > res.cuotasCanceladas"
                            [class.text-muted-foreground]="i > res.cuotasCanceladas"
                            [class.border]="i > res.cuotasCanceladas"
                            [class.border-border]="i > res.cuotasCanceladas">
                            {{ i }}
                          </div>
                          <span class="text-[8px] text-muted-foreground font-bold">C{{ i }}</span>
                        </div>
                      }
                    </div>
                  </div>

                  <!-- Habilitaciones por Parcial -->
                  <div>
                    <h5 class="text-xs font-extrabold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                      <i class="pi pi-check-square text-primary text-xs"></i> Habilitación para Evaluaciones Oficiales
                    </h5>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <!-- 1er Parcial -->
                      <div 
                        class="p-3.5 rounded-xl border transition-all"
                        [ngClass]="res.habilitadoPrimerParcial ? 'bg-emerald-50 border-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800' : 'bg-rose-50 border-rose-300 dark:bg-rose-950/40 dark:border-rose-800'">
                        <div class="flex items-center justify-between">
                          <span class="text-[11px] font-black uppercase text-foreground">1er Parcial</span>
                          @if (res.habilitadoPrimerParcial) {
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              HABILITADO
                            </span>
                          } @else {
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                              NO HABILITADO
                            </span>
                          }
                        </div>
                        <p class="text-[10px] text-muted-foreground mt-2">
                          Requiere: <strong class="text-foreground">Cuota {{ res.cuotaRequerida1P }}</strong>
                        </p>
                      </div>

                      <!-- 2do Parcial -->
                      <div 
                        class="p-3.5 rounded-xl border transition-all"
                        [ngClass]="res.habilitadoSegundoParcial ? 'bg-emerald-50 border-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800' : 'bg-rose-50 border-rose-300 dark:bg-rose-950/40 dark:border-rose-800'">
                        <div class="flex items-center justify-between">
                          <span class="text-[11px] font-black uppercase text-foreground">2do Parcial</span>
                          @if (res.habilitadoSegundoParcial) {
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              HABILITADO
                            </span>
                          } @else {
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                              NO HABILITADO
                            </span>
                          }
                        </div>
                        <p class="text-[10px] text-muted-foreground mt-2">
                          Requiere: <strong class="text-foreground">Cuota {{ res.cuotaRequerida2P }}</strong>
                        </p>
                      </div>

                      <!-- Examen Final -->
                      <div 
                        class="p-3.5 rounded-xl border transition-all"
                        [ngClass]="res.habilitadoExamenFinal ? 'bg-emerald-50 border-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800' : 'bg-rose-50 border-rose-300 dark:bg-rose-950/40 dark:border-rose-800'">
                        <div class="flex items-center justify-between">
                          <span class="text-[11px] font-black uppercase text-foreground">Examen Final</span>
                          @if (res.habilitadoExamenFinal) {
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              HABILITADO
                            </span>
                          } @else {
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                              NO HABILITADO
                            </span>
                          }
                        </div>
                        <p class="text-[10px] text-muted-foreground mt-2">
                          Requiere: <strong class="text-foreground">Cuota {{ res.cuotaRequeridaFinal }}</strong>
                        </p>
                      </div>
                    </div>
                  </div>

                  <!-- Materias Inscritas -->
                  @if (res.materias && res.materias.length > 0) {
                    <div>
                      <h5 class="text-xs font-extrabold uppercase tracking-wider text-muted-foreground mb-2 flex items-center justify-between">
                        <span class="flex items-center gap-1.5">
                          <i class="pi pi-book text-primary text-xs"></i> Materias Registradas en el Semestre ({{ res.materias.length }})
                        </span>
                      </h5>
                      <div class="overflow-x-auto rounded-xl border border-border">
                        <table class="w-full text-xs">
                          <thead class="bg-muted text-[10px] font-black uppercase text-muted-foreground tracking-wider border-b border-border">
                            <tr>
                              <th class="p-2.5 text-left">Materia</th>
                              <th class="p-2.5 text-left">Grupo & Docente</th>
                              <th class="p-2.5 text-center">Etapa / Parcial</th>
                              <th class="p-2.5 text-center">Cuota Req.</th>
                              <th class="p-2.5 text-center">Estado Habilitación</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-border">
                            @for (mat of res.materias; track mat.rolExamenId) {
                              <tr class="hover:bg-muted/30 transition-colors">
                                <td class="p-2.5">
                                  <strong class="text-foreground">{{ mat.materiaNombre }}</strong>
                                  <span class="block text-[10px] font-mono text-muted-foreground">{{ mat.materiaCodigo }}</span>
                                </td>
                                <td class="p-2.5">
                                  <span class="inline-block px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold font-mono text-foreground mr-1">
                                    {{ mat.grupo }}
                                  </span>
                                  <span class="text-[11px] text-muted-foreground">{{ mat.docenteNombre || 'Docente asignado' }}</span>
                                </td>
                                <td class="p-2.5 text-center">
                                  <span class="text-[10px] font-semibold text-muted-foreground">
                                    {{ mat.tipoParcial || 'Examen' }}
                                  </span>
                                </td>
                                <td class="p-2.5 text-center font-mono font-bold text-foreground">
                                  Cuota {{ mat.cuotaRequerida }}
                                </td>
                                <td class="p-2.5 text-center">
                                  @if (mat.habilitado) {
                                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                      <i class="pi pi-check text-[9px]"></i> Habilitado
                                    </span>
                                  } @else {
                                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                                      <i class="pi pi-times text-[9px]"></i> Inhabilitado
                                    </span>
                                  }
                                </td>
                              </tr>
                            }
                          </tbody>
                        </table>
                      </div>
                    </div>
                  } @else {
                    <div class="p-4 rounded-xl bg-muted/40 border border-border text-center text-xs text-muted-foreground">
                      No se detectaron materias inscritas en el rol actual para este estudiante.
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Footer -->
            <div class="bg-muted/60 border-t border-border p-3 flex items-center justify-end shrink-0">
              <button 
                (click)="cerrarModalConsultaCuotas()" 
                class="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: DETALLE DE ESTUDIANTES REZAGADOS / REPROGRAMADOS -->
      @if (dialogDetalleRezagados()) {
        <div class="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div class="bg-card border border-amber-300 rounded-2xl max-w-4xl w-full max-h-[88vh] shadow-2xl overflow-hidden flex flex-col">
            <div class="p-5 border-b border-border bg-amber-500/5 flex items-start justify-between gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center">
                  <i class="pi pi-users text-lg"></i>
                </div>
                <div>
                  <h3 class="text-sm font-black text-foreground">Estudiantes con Examen Reprogramado</h3>
                  <p class="text-xs text-muted-foreground">
                    {{ evaluacionSeleccionadaRezagados()?.codigo }} · {{ evaluacionSeleccionadaRezagados()?.materia }} · Grupo {{ evaluacionSeleccionadaRezagados()?.grupo }}
                  </p>
                </div>
              </div>
              <button (click)="cerrarModalDetalleRezagados()" class="text-muted-foreground hover:text-foreground cursor-pointer">
                <i class="pi pi-times"></i>
              </button>
            </div>
            <div class="p-5 overflow-y-auto">
              @if (cargandoDetalleRezagados()) {
                <div class="py-10 text-center text-xs font-bold text-muted-foreground">
                  <i class="pi pi-spinner pi-spin text-amber-600 mr-2"></i>Consultando estudiantes reprogramados...
                </div>
              } @else if (estudiantesRezagadosDetalle().length === 0) {
                <div class="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-xs text-muted-foreground">
                  No se encontraron estudiantes reprogramados registrados en este examen.
                </div>
              } @else {
                <div class="rounded-xl border border-border overflow-hidden">
                  <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr class="bg-muted/50 border-b border-border text-[10px] font-black uppercase tracking-wide text-muted-foreground">
                          <th class="p-2.5">Código</th>
                          <th class="p-2.5">Estudiante</th>
                          <th class="p-2.5 text-center">Modalidad</th>
                          <th class="p-2.5 text-center">Variante</th>
                          <th class="p-2.5">Fecha / Usuario</th>
                          <th class="p-2.5 text-right">Nota /100</th>
                          <th class="p-2.5 text-center">Estado / SEA</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border">
                        @for (est of estudiantesRezagadosDetalle(); track est.codigoEstudiante) {
                          <tr class="hover:bg-muted/20">
                            <td class="p-2.5 font-mono font-bold text-primary">{{ est.codigoEstudiante }}</td>
                            <td class="p-2.5 font-bold text-foreground">{{ est.nombreCompleto }}</td>
                            <td class="p-2.5 text-center">
                              @if (est.origen === 'ESCRITO_REZAGADO') {
                                <span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300">Escrito OMR</span>
                              } @else if (est.origen === 'AGENDADO_DIRECCION') {
                                <span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-sky-100 text-sky-900 border border-sky-300">Agendado Dir.</span>
                              } @else {
                                <span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-blue-100 text-blue-900 border border-blue-300">Oral Reprog.</span>
                              }
                            </td>
                            <td class="p-2.5 text-center">
                              @if (est.letraVariante) {
                                <span class="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-mono font-black text-[10px]">Tipo {{ est.letraVariante }}</span>
                              } @else {
                                <span class="text-muted-foreground">—</span>
                              }
                            </td>
                            <td class="p-2.5 text-[11px] text-muted-foreground">
                              <div>{{ est.fechaProgramada ? (est.fechaProgramada + (est.horarioProgramado ? ' · ' + est.horarioProgramado : '')) : (est.fechaExamenReprogramado || (est.fechaGeneracionRezagado ? formatearFechaHoraAuditoria(est.fechaGeneracionRezagado) : '—')) }}</div>
                              @if (est.generadoPor) {
                                <div class="text-[10px] font-mono">Por: {{ est.generadoPor }}</div>
                              }
                            </td>
                            <td class="p-2.5 text-right font-mono font-black text-foreground">
                              {{ est.notaSobre100 !== null && est.notaSobre100 !== undefined ? est.notaSobre100 : '—' }}
                            </td>
                            <td class="p-2.5 text-center">
                              <div class="flex flex-col items-center gap-0.5">
                                <span class="px-2 py-0.5 rounded text-[9px] font-black"
                                      [class.bg-emerald-100]="est.estadoCalificacion === 'APROBADO'"
                                      [class.text-emerald-800]="est.estadoCalificacion === 'APROBADO'"
                                      [class.bg-sky-100]="est.estadoCalificacion === 'AGENDADO'"
                                      [class.text-sky-800]="est.estadoCalificacion === 'AGENDADO'"
                                      [class.bg-amber-100]="est.estadoCalificacion === 'REPROBADO' || est.estadoCalificacion === 'PENDIENTE'"
                                      [class.text-amber-800]="est.estadoCalificacion === 'REPROBADO' || est.estadoCalificacion === 'PENDIENTE'"
                                      [class.bg-rose-100]="est.estadoCalificacion === 'ANULADO'"
                                      [class.text-rose-800]="est.estadoCalificacion === 'ANULADO'">
                                  {{ est.estadoCalificacion || 'PENDIENTE' }}
                                </span>
                                @if (est.sincronizadoSea) {
                                  <span class="text-[9px] font-bold text-emerald-700"><i class="pi pi-check text-[8px]"></i> SEA</span>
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
            </div>
            <div class="p-3 bg-muted/60 border-t border-border flex justify-end shrink-0">
              <button (click)="cerrarModalDetalleRezagados()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- MODAL: AGENDAR EXAMEN REPROGRAMADO (DIRECTOR / EVALUACIONES) -->
      <app-agendar-reprogramacion-modal
        [visible]="dialogAgendarReprogramacion()"
        [rolExamenId]="evaluacionParaAgendarReprogramacion()?.id || ''"
        [materiaCodigo]="evaluacionParaAgendarReprogramacion()?.codigo || ''"
        [materiaNombre]="evaluacionParaAgendarReprogramacion()?.materia || ''"
        [grupo]="evaluacionParaAgendarReprogramacion()?.grupo || ''"
        [tipoParcial]="evaluacionParaAgendarReprogramacion()?.tipo || ''"
        [fechaOriginal]="evaluacionParaAgendarReprogramacion()?.fecha || ''"
        [puedeEditarAgenda]="esDirectorCarrera() || esAdministradorSistema() || esResponsableEvaluaciones()"
        [puedeEditarFechaHora]="esAdministradorSistema()"
        (closed)="cerrarModalAgendarReprogramacion()"
        (changed)="alCambiarAgendaReprogramacion()" />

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
export class EvaluacionesDiaComponent implements OnInit, OnDestroy {
  private readonly _sanitizer = inject(DomSanitizer);
  private readonly _http = inject(HttpClient);
  private readonly _gateway = inject(UnitepcGatewayService);
  private readonly _auth = inject(AuthService);
  private readonly _rolService = inject(RolExamenService);
  private readonly _studentService = inject(EstudiantesGatewayService);
  private readonly _generacionTypst = inject(GeneracionTypstService);
  private readonly _bancoService = inject(BancoPreguntasService);
  private readonly _cartillasOmr = inject(CartillasOmrService);
  private readonly _omrService = inject(OmrProcesamientoService);
  private readonly _configuracionEvaluaciones = inject(ConfiguracionEvaluacionesService);
  private readonly _sinCartillaService = inject(ExamenSinCartillaService);
  private readonly _feedback = inject(UiFeedbackService);
  private readonly _campusCarreras = inject(CampusCarrerasService);
  private readonly _sincronizacionSeaService = inject(SincronizacionSeaService);

  // Sedes y Carreras desde SEA Gateway
  public sedes = signal<BranchOffice[]>([]);
  public sedeSeleccionada = signal<BranchOffice | null>(null);
  public campuses = signal<CampusDisponible[]>([]);
  public campusSeleccionado = signal<CampusDisponible | null>(null);
  public readonly campusTodosCodigo = '__TODOS__';
  public todosCampusesSeleccionados = signal<boolean>(false);

  public carreras = signal<Career[]>([]);
  public carreraSeleccionada = signal<Career | null>(null);

  public cargando = signal<boolean>(false);
  public cargandoCarreras = signal<boolean>(false);
  public cargandoCampus = signal<boolean>(false);

  // Rezagados: selección de estudiantes y generación de nuevas variantes (parciales y final con cartilla ya generado)
  public readonly mostrarSeleccionRezagados = computed<boolean>(() => {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || item.modalidad !== 'PRESENCIAL_CARTILLA') return false;
    if (this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA') return false;
    if (!['Generado', 'Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado', 'Confirmado'].includes(item.etapa)) {
      return false;
    }
    return this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones();
  });
  public estudiantesSeleccionadosRezagados = signal<Set<string>>(new Set());
  public rezagadosCantidadVariantes = signal<number>(1);
  public rezagadosCantidadPreguntas = signal<number>(60);
  public generandoVariantesRezagados = signal<boolean>(false);
  public pdfRezagadosGeneradoPath = signal<string | null>(null);

  public toggleEstudianteRezagado(codigo: string): void {
    const next = new Set(this.estudiantesSeleccionadosRezagados());
    if (next.has(codigo)) next.delete(codigo);
    else next.add(codigo);
    this.estudiantesSeleccionadosRezagados.set(next);
  }

  public limpiarSeleccionRezagados(): void {
    this.estudiantesSeleccionadosRezagados.set(new Set());
  }

  public generarNuevasVariantesRezagados(): void {
    const evalItem = this.evaluacionSeleccionadaCartillas();
    const codigos = Array.from(this.estudiantesSeleccionadosRezagados());
    if (!evalItem || codigos.length === 0 || this.generandoVariantesRezagados()) return;

    this.generandoVariantesRezagados.set(true);
    this.pdfRezagadosGeneradoPath.set(null);
    this._generacionTypst.solicitarGeneracionRezagados({
      rolExamenId: evalItem.id,
      seaGroupId: evalItem.seaGroupId,
      codigosEstudiantes: codigos,
      cantidadVariantes: this.rezagadosCantidadVariantes(),
      cantidadPreguntas: this.rezagadosCantidadPreguntas()
    }).subscribe({
      next: res => {
        const jobId = res?.jobId;
        if (!jobId) {
          this.generandoVariantesRezagados.set(false);
          this._mostrarToast('No se recibió jobId para la generación de reprogramados.', 'error');
          return;
        }
        const poll = setInterval(() => {
          this._generacionTypst.consultarResultado(jobId).subscribe({
            next: estado => {
              if (estado?.estado === 'COMPLETADO') {
                clearInterval(poll);
                this.generandoVariantesRezagados.set(false);
                const pdfPath = estado.mapeos?.[0]?.cuadernilloPdfPath || estado.variantes?.[0]?.archivoPdfPath || null;
                this.pdfRezagadosGeneradoPath.set(pdfPath);
                this.limpiarSeleccionRezagados();
                this._mostrarToast(`Nuevas variantes generadas para ${codigos.length} estudiante(s) reprogramado(s).`, 'success');
                this._cartillasOmr.obtenerPreparacion(evalItem.id).subscribe(prep => this.loteCartillasActual.set(prep));
                this._rolService.obtenerRezagados(evalItem.id).subscribe({
                  next: rez => this.evaluaciones.update(lista => lista.map(ev =>
                    ev.id === evalItem.id
                      ? { ...ev, cantidadRezagados: rez.length, tieneRezagados: rez.length > 0 }
                      : ev
                  ))
                });
                this._rolService.obtenerPorId(evalItem.id).subscribe({
                  next: rolActualizado => {
                    const uiActualizado = this._mapearRolResponseA_UI(rolActualizado);
                    this.evaluaciones.update(lista => lista.map(ev => ev.id === evalItem.id ? uiActualizado : ev));
                    this.evaluacionSeleccionadaCartillas.set(uiActualizado);
                  }
                });
              } else if (estado?.estado && estado.estado.startsWith('ERROR')) {
                clearInterval(poll);
                this.generandoVariantesRezagados.set(false);
                this._mostrarToast(estado.mensaje || 'Error al generar variantes para reprogramados.', 'error');
              }
            },
            error: () => {
              clearInterval(poll);
              this.generandoVariantesRezagados.set(false);
              this._mostrarToast('Error consultando estado de generación de reprogramados.', 'error');
            }
          });
        }, 1500);
      },
      error: err => {
        this.generandoVariantesRezagados.set(false);
        this._mostrarToast(err?.error?.message || 'Error al solicitar generación de reprogramados.', 'error');
      }
    });
  }

  public descargarPdfRezagados(): void {
    const path = this.pdfRezagadosGeneradoPath();
    if (!path) return;
    this._generacionTypst.descargarArchivo(path).subscribe({
      next: blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `examen_reprogramados_${Date.now()}.pdf`;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => this._mostrarToast('No se pudo descargar el PDF de reprogramados.', 'error')
    });
  }
  public readonly esPersonalEvaluaciones = computed(
    () => this._auth.usuario()?.rol === 'PERSONAL_EVALUACIONES'
  );
  public readonly esResponsableEvaluaciones = computed(
    () => this._auth.usuario()?.rol === 'RESPONSABLE_EVALUACIONES'
  );
  public readonly esAdministradorSistema = computed(
    () => this._auth.usuario()?.rol === 'ADMINISTRADOR_SISTEMA'
  );
  public readonly esEvaluacionesPorCampus = computed(
    () => this.esPersonalEvaluaciones()
  );
  public readonly puedeListarTodasLasCarreras = computed(
    () => this.esPersonalEvaluaciones()
      || this.esResponsableEvaluaciones()
      || this.esAdministradorSistema()
  );
  public readonly carreraTodasCodigo = '__TODAS_LAS_CARRERAS__';
  public todasCarrerasSeleccionadas = signal(false);
  public readonly esDirectorCarrera = computed(
    () => this._auth.usuario()?.rol === 'DIRECTOR_CARRERA'
  );
  public readonly esVicerrector = computed(
    () => this._auth.usuario()?.rol === 'VICERRECTOR'
  );
  public readonly esConsultaAcademica = computed(
    () => this.esDirectorCarrera() || this.esVicerrector()
  );

  public readonly puedeConsultarCuotas = computed(
    () => this.esPersonalEvaluaciones()
      || this.esResponsableEvaluaciones()
      || this.esAdministradorSistema()
  );

  // Modal de Consulta Ágil de Cuotas de Estudiante
  public dialogConsultaCuotas = signal<boolean>(false);
  public codigoEstudianteBusquedaCuotas = signal<string>('');
  public cargandoConsultaCuotas = signal<boolean>(false);
  public resultadoConsultaCuotas = signal<ConsultaCuotasEstudianteResponse | null>(null);
  public errorConsultaCuotas = signal<string | null>(null);

  // Modal de Diagnóstico y Reparación de Bancos Cifrados (Solo Admin)
  public dialogDiagnosticoBancos = signal<boolean>(false);
  public cargandoDiagnosticoBancos = signal<boolean>(false);
  public reparandoDiagnosticoBancos = signal<boolean>(false);
  public reparandoBancoId = signal<string | null>(null);
  public rolExamenDiagnosticoSeleccionado = signal<EvaluacionItemUI | null>(null);
  public resultadoDiagnosticoBancos = signal<DiagnosticoBancosResponse | null>(null);
  public resultadoReparacionBancos = signal<ReparacionBancosResponse | null>(null);
  public errorDiagnosticoBancos = signal<string | null>(null);

  // Filtros Parametrizados
  public filtroParcial: string = this._configuracionEvaluaciones.resolverParcialDisplayCorto();
  public filtroModalidad: 'Todos' | 'PRESENCIAL_CARTILLA' | 'PRESENCIAL_SIN_CARTILLA' | 'VIRTUAL' = 'Todos';
  
  // La lista debe abrir mostrando la programación disponible. El usuario
  // puede acotar el rango manualmente cuando necesite revisar una fecha.
  public filtroFechaInicio = this.fechaActualLocal();
  public filtroFechaFin = this.fechaActualLocal();

  public busquedaTexto = '';
  public filtrosActualizados = signal(0);
  public columnaOrden = signal<ColumnaOrdenEvaluaciones>('fechaHora');
  public direccionOrden = signal<'asc' | 'desc'>('asc');
  
  // Multi-Selección de Estados
  public estadosSeleccionados = signal<string[]>([]);
  public soloConRezagados = signal<boolean>(false);
  public soloConAgendaReprogramada = signal<boolean>(false);
  public dialogDetalleRezagados = signal<boolean>(false);
  public evaluacionSeleccionadaRezagados = signal<EvaluacionItemUI | null>(null);
  public estudiantesRezagadosDetalle = signal<EstudianteRezagadoDto[]>([]);
  public cargandoDetalleRezagados = signal<boolean>(false);
  public dialogAgendarReprogramacion = signal<boolean>(false);
  public evaluacionParaAgendarReprogramacion = signal<EvaluacionItemUI | null>(null);

  public totalEvaluacionesConRezagados = computed(() =>
    this.evaluaciones().filter(e => e.tieneRezagados === true).length
  );
  public totalEvaluacionesConAgendaReprogramada = computed(() =>
    this.evaluaciones().filter(e => (e.cantidadReprogramadosAgendados || 0) > 0).length
  );

  public readonly listaEtapas: string[] = [
    'Programado', 'Validado', 'Generado', 'Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado'
  ];

  // Flujo oficial único. Pendiente de notas habilita la carga de resultados
  // del docente; Calificado es el estado final para cualquier modalidad.
  public readonly flujoOficial: StepDef[] = [
    { key: 'Programado', label: 'Programado', icon: 'pi pi-calendar' },
    { key: 'Validado', label: 'Validado', icon: 'pi pi-shield' },
    { key: 'Generado', label: 'Generado', icon: 'pi pi-bolt' },
    { key: 'Impreso', label: 'Impreso', icon: 'pi pi-print' },
    { key: 'Entregado', label: 'Entregado', icon: 'pi pi-send' },
    { key: 'Devuelto', label: 'Devuelto', icon: 'pi pi-replay' },
    { key: 'Pendiente de notas', label: 'Pendiente de notas', icon: 'pi pi-upload' },
    { key: 'Calificado', label: 'Calificado', icon: 'pi pi-check-circle' }
  ];

  // Modales
  public dialogReporteDiario = signal<boolean>(false);
  public evaluacionSeleccionadaParaValidar = signal<EvaluacionItemUI | null>(null);
  public evaluacionSeleccionadaParaParametrizar = signal<EvaluacionItemUI | null>(null);
  public evaluacionSeleccionadaParaBitacora = signal<EvaluacionItemUI | null>(null);
  public auditoriaBitacora = signal<AuditoriaRolExamen[]>([]);
  public cargandoBitacora = signal<boolean>(false);
  public errorBitacora = signal<string>('');
  public evaluacionSeleccionadaParaReestablecer = signal<EvaluacionItemUI | null>(null);
  public motivoReestablecimiento = '';
  public restableciendo = signal<boolean>(false);
  public evaluacionSeleccionadaParaRestaurar = signal<EvaluacionItemUI | null>(null);
  public motivoRestauracion = '';
  public restaurando = signal<boolean>(false);

  public dialogVisorExamen = signal<boolean>(false);
  public tabVisorActiva = signal<'examen' | 'patron'>('examen');
  public evaluacionActivaVisor = signal<EvaluacionItemUI | null>(null);
  public dialogConfiguracionGeneracion = signal<boolean>(false);
  public evaluacionSeleccionadaConfiguracion = signal<EvaluacionItemUI | null>(null);
  public configuracionGeneracion = signal<ConfiguracionGeneracion | null>(null);
  public cargandoConfiguracionGeneracion = signal<boolean>(false);
  public dialogPatronCalificado = signal<boolean>(false);
  public evaluacionSeleccionadaPatron = signal<EvaluacionItemUI | null>(null);
  public patronCalificado = signal<PatronCalificadoResponse | null>(null);
  public cargandoPatronCalificado = signal<boolean>(false);
  public errorPatronCalificado = signal<string | null>(null);
  public imprimiendoPatronCalificado = signal<boolean>(false);
  public estadoMarcas = signal<Record<string, string>>({});
  public estadoListas = signal<Record<string, string>>({});

  // Generación real vía backend
  public bancoSeleccionado = signal<BancoPreguntasResponse | null>(null);
  public generandoTypst = signal<boolean>(false);
  public errorGeneracionTypst = signal<string | null>(null);
  public resultadoGeneracionTypst = signal<GeneracionTypstResultado | null>(null);
  public jobIdGeneracionTypst = signal<string | null>(null);

  // Estados para cola + worker de generación
  public dialogQueueWorker = signal<boolean>(false);
  public queueProgress = signal<number>(0);
  public queuePasoActual = signal<string>('Iniciando encolado...');
  public queueLogs = signal<string[]>([]);
  public queueJobCompleted = signal<boolean>(false);
  public queueJobId = 84920;

  // Supervisión administrativa de la cola RabbitMQ.
  public dialogSupervisionCola = signal<boolean>(false);
  public colaGeneracion = signal<GeneracionColaResponse | null>(null);
  public cargandoCola = signal<boolean>(false);
  public errorCola = signal<string | null>(null);

  // Estudiantes
  public estudiantesInscritos = signal<EstudianteInscrito[]>([]);
  public cargandoEstudiantesInscritos = signal<boolean>(false);
  public errorEstudiantesInscritos = signal<string | null>(null);
  // Configuración global administrable: cantidad máxima de estudiantes por variante.
  public ratioEstudiantesPorVariante = signal<number>(5);
  public duracionExamenVirtualMinutos = signal<number>(45);
  public configuracionParcialActual = computed(() => {
    const item = this.evaluacionSeleccionadaParaParametrizar();
    const tipo = item?.tipo?.toLowerCase() || '';
    const clave = tipo.includes('final')
      ? 'FINAL'
      : tipo.includes('2da')
        ? '2DA_INSTANCIA'
        : tipo.includes('2do')
          ? '2P'
          : '1P';
    const configuracion = this._configuracionEvaluaciones.configuracion();
    const parcial = configuracion.estructuraPreguntas?.[clave] || { totalPreguntas: 30, facil: 7, medio: 16, dificil: 7 };
    return { ...parcial, formatoHoja: configuracion.formatoHoja, tipoLetra: configuracion.tipoLetra, tamanoLetraPt: configuracion.tamanoLetraPt };
  });
  public estudianteSeleccionadoIdx = signal<number>(0);
  public variantesCompiladas = signal<VarianteCompilada[]>([]);
  public modoUnificado = signal<boolean>(false);

  // Parámetros oficiales de hoja y tipografía
  public paramTamanoHoja = 'Oficio (Folio UNITEPC)';
  public paramTipoFuente: string = 'Times New Roman';
  public paramTamanoFuente: number = 11;
  public paramEspaciado: string = '1em';

  public archivoExcelNombre = signal<string | null>(null);
  public toastMessage = signal<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  public evaluacionSeleccionadaCartillas = signal<EvaluacionItemUI | null>(null);
  public loteCartillasActual = signal<PreparacionCartillasOmr | null>(null);
  public cargandoCartillas = signal<boolean>(false);
  public generandoCartillas = signal<boolean>(false);
  public generandoListaCartillas = signal<boolean>(false);
  public sincronizandoNomina = signal<boolean>(false);
  public dialogGenerarExamenIndividual = signal<boolean>(false);
  public estudianteSeleccionadoParaExamen = signal<CartillaOmr | null>(null);
  public variantesDisponibles = signal<string[]>(['A']);
  public varianteSeleccionada = signal<string>('A');
  public esModoNuevaVariante = signal<boolean>(false);
  public siguienteVarianteNueva = computed<string>(() => {
    const existentes = this.variantesDisponibles().map(v => v.toUpperCase().trim());
    const abcd = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    for (const l of abcd) {
      if (!existentes.includes(l)) return l;
    }
    return 'Z';
  });
  public generandoExamenIndividual = signal<boolean>(false);
  public simulandoRezagado = signal<boolean>(false);
  public readonly esEntornoLocal: boolean = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  // Historial de Versiones Generadas (ADMINISTRADOR_SISTEMA)
  public readonly dialogHistorialGeneraciones = signal<boolean>(false);
  public readonly evaluacionSeleccionadaHistorial = signal<EvaluacionItemUI | null>(null);
  public readonly historialGeneraciones = signal<GeneracionHistorialItem[]>([]);
  public readonly cargandoHistorialGeneraciones = signal<boolean>(false);
  public readonly restaurandoGeneracion = signal<boolean>(false);
  public readonly jobIdExpandido = signal<string | null>(null);

  // Conciliación de colegiaturas y pagos de último momento en entrega/devolución
  public dialogConciliacionDevolucion = signal<boolean>(false);
  public conciliacionDevolucionActual = signal<ConciliacionEntregaResponse | null>(null);
  public evaluacionParaDevolucion = signal<EvaluacionItemUI | null>(null);
  public procesandoConciliacionDevolucion = signal<boolean>(false);
  public regularizadosMarcadosRindieron = signal<Set<string>>(new Set<string>());
  public previewListaEntrega = signal<{
    url: string;
    segura: SafeResourceUrl;
    nombre: string;
    totalEstudiantes: number;
    totalHabilitados: number;
    totalNoHabilitados: number;
    titulo?: string;
    subtitulo?: string;
    esActaRegularizaciones?: boolean;
    totalRegularizados?: number;
  } | null>(null);

  public totalMateriasConRegularizaciones = computed(() => {
    return this.evaluaciones().filter(item => this.tieneConciliacionConRegularizados(item)).length;
  });

  // Confirmación explícita antes de llevar un examen sin cartilla a Impreso.
  public dialogImpresionSinCartilla = signal<boolean>(false);
  public evaluacionSeleccionadaImpresionSinCartilla = signal<EvaluacionItemUI | null>(null);
  public documentoSinCartilla = signal<DocumentoSinCartilla | null>(null);
  public cargandoDocumentoSinCartilla = signal<boolean>(false);
  public descargandoDocumentoSinCartilla = signal<boolean>(false);
  public archivoSinCartillaDescargado = signal<boolean>(false);
  public confirmandoImpresionSinCartilla = signal<boolean>(false);
  public errorDocumentoSinCartilla = signal<string | null>(null);

  // Calificación OMR integrada al flujo de estados.
  public dialogCalificacionOmr = signal<boolean>(false);
  public evaluacionSeleccionadaOmr = signal<EvaluacionItemUI | null>(null);
  public archivoOmrSeleccionado = signal<File | null>(null);
  public impresoraCalificacionOmr = signal<string>('');
  public permitirCantidadDiferenteOmr = signal<boolean>(false);
  public reemplazarCalificacionesPreviasOmr = signal<boolean>(false);
  public eliminandoCalificacionOmrCodigo = signal<string | null>(null);
  public procesandoCalificacionOmr = signal<boolean>(false);
  public guardandoCalificacionOmr = signal<boolean>(false);
  public resultadoCalificacionOmr = signal<OmrJobResponse | null>(null);
  public mensajeCalificacionOmr = signal<string | null>(null);
  public errorCalificacionOmr = signal<boolean>(false);
  public porcentajeProgresoOmr = signal<number>(0);
  public pasoActualProgresoOmr = signal<string>('Iniciando procesamiento...');
  public tiempoTranscurridoOmr = signal<number>(0);
  private _intervaloProgresoOmr: any = null;
  private _inicioTiempoProgresoOmr: number = 0;
  public edicionesOmr = signal<Record<number, { codigo: string }>>({});
  public edicionesRespuestasOmr = signal<Record<string, string>>({});
  public previewPaginasOmr = signal<string[]>([]);
  public cargandoPreviewOmr = signal<boolean>(false);
  public paginaPreviewOmr = signal<number | null>(null);
  public paginasPreviewOcultas = signal<Record<number, boolean>>({});
  public tabRespuestasOmr = signal<Record<number, '1-40' | '41-60'>>({});
  public recalibrandoOmr = signal<Record<number, boolean>>({});
  public anulacionesOmr = signal<AnulacionPreguntaOmr[]>([]);
  public dialogAnulacionOmr = signal(false);
  public preguntaSeleccionadaAnulacionOmr = signal<{ lectura?: OmrLecturaResponse; letraVariante?: string; pregunta: number } | null>(null);
  public motivoAnulacionOmr = '';
  public guardandoAnulacionOmr = signal(false);
  public propagarAnulacionOmr = signal<boolean>(true);
  public variantesVinculadasAnulacion = signal<VarianteVinculada[]>([]);
  public cargandoVariantesVinculadasAnulacion = signal<boolean>(false);
  public filtroVarianteOmr = signal<string>('TODAS');

  // Recalificación OMR
  public dialogRecalificarOmr = signal<boolean>(false);
  public evaluacionSeleccionadaRecalificar = signal<EvaluacionItemUI | null>(null);
  public motivoRecalificarOmr = signal<string>('');
  public guardandoRecalificarOmr = signal<boolean>(false);

  // Edición de clave patrón oficial (corrección de clave docente)
  public dialogEditarClaveOmr = signal<boolean>(false);
  public preguntaSeleccionadaClaveOmr = signal<{
    lectura?: OmrLecturaResponse;
    variante: string;
    numeroPregunta: number;
    claveActual: string;
  } | null>(null);
  public nuevaClaveOmr = signal<string>('');
  public propagarClaveOmr = signal<boolean>(true);
  public motivoEdicionClaveOmr = signal<string>('');
  public variantesVinculadasClave = signal<VarianteVinculada[]>([]);
  public cargandoVariantesVinculadasClave = signal<boolean>(false);
  public guardandoEdicionClaveOmr = signal<boolean>(false);

  // Gestión de patrones del docente y anulaciones por variante
  public dialogGestionPatronesAnulaciones = signal<boolean>(false);
  public cargandoPatronGestion = signal<boolean>(false);
  public errorPatronGestion = signal<string | null>(null);
  public patronGestionOmr = signal<PatronCalificadoResponse | null>(null);
  public varianteActivaGestion = signal<string>('A');
  public recalibrandoLoteMemoria = signal<boolean>(false);

  // Anulación individual de examen de estudiante
  public dialogAnularExamenEstudiante = signal<boolean>(false);
  public estudianteSeleccionadoAnulacion = signal<{
    codigo: string;
    nombre?: string;
    anulado: boolean;
    pagina?: number;
    calificacionId?: number;
  } | null>(null);
  public motivoAnulacionExamenEstudiante = signal<string>('');
  public guardandoAnulacionExamenEstudiante = signal<boolean>(false);

  // Consulta de notas ya persistidas.
  public dialogNotasOmr = signal<boolean>(false);
  public evaluacionSeleccionadaNotas = signal<EvaluacionItemUI | null>(null);
  public notasOmr = signal<CalificacionOmrResponse[]>([]);
  public cargandoNotasOmr = signal<boolean>(false);
  public escaneadosNotasOmr = computed(() => {
    const archivos = new Map<string, { id: number; estudiantes: number }>();
    for (const nota of this.notasOmr()) {
      if (!nota.archivoEscaneadoPath) continue;
      const archivo = archivos.get(nota.archivoEscaneadoPath);
      if (archivo) archivo.estudiantes++;
      else archivos.set(nota.archivoEscaneadoPath, { id: nota.id, estudiantes: 1 });
    }
    return [...archivos.values()];
  });
  public escaneadoOmrSeleccionado = signal<number | null>(null);
  public cargandoEscaneadoOmr = signal(false);
  public errorEscaneadoOmr = signal<string | null>(null);
  public previewEscaneadoGuardado = signal<{ url: string; segura: SafeResourceUrl; pdf: boolean } | null>(null);
  private _consultaEscaneadoOmr?: Subscription;

  // Reprogramación de calificaciones OMR (examen oral extemporáneo)
  public dialogReprogramarEstudiante = signal<boolean>(false);
  public estudianteSeleccionadoReprogramar = signal<{
    codigo: string;
    nombre?: string;
    variante?: string;
    nota60?: number;
    nota100?: number;
    esReprogramado?: boolean;
    fechaExamenReprogramado?: string;
    motivo?: string;
    comprobante?: string;
    observaciones?: string;
  } | null>(null);
  public nominaEstudiantesReprogramacion = signal<EstudianteNominaOmr[]>([]);
  public cargandoNominaReprogramacion = signal<boolean>(false);
  public guardandoReprogramacion = signal<boolean>(false);
  public reprogramacionCodigoEstudiante = signal<string>('');
  public reprogramacionFechaExamen = signal<string>('');
  public reprogramacionNota100 = signal<number | null>(null);
  public reprogramacionNota60 = signal<number | null>(null);
  public reprogramacionMotivo = signal<string>('');
  public reprogramacionComprobante = signal<string>('');
  public reprogramacionObservaciones = signal<string>('');
  public totalReprogramados = computed(() => this.notasOmr().filter(n => n.esReprogramado).length);
  public totalCalificadosOmr = computed(() => this.notasOmr().filter(n => n.id !== null && n.estadoCalificacion !== 'SIN_CALIFICACION').length);

  // Carga manual de notas para exámenes sin cartilla.
  public dialogNotasDocente = signal<boolean>(false);
  public evaluacionSeleccionadaNotasDocente = signal<EvaluacionItemUI | null>(null);
  public notasDocente = signal<NotaDocenteSinCartilla[]>([]);
  public cargandoNotasDocente = signal<boolean>(false);
  public guardandoNotasDocente = signal<boolean>(false);
  public totalReprogramadosDocente = computed(() => this.notasDocente().filter(n => n.esReprogramado).length);

  // Operación y resultados del examen virtual.
  public dialogSalaVirtual = signal<boolean>(false);
  public salaVirtualCreada = signal<SalaVirtualOperacion | null>(null);
  public salaVirtualExistente = signal<boolean>(false);
  public evaluacionSeleccionadaSala = signal<EvaluacionItemUI | null>(null);
  public accesosVirtuales = signal<AccesoVirtualGenerado[]>([]);
  public tokenGrupoVirtual = signal<string | null>(null);
  public emitiendoTokenGrupoVirtual = signal<boolean>(false);
  public creandoSalaVirtual = signal<boolean>(false);
  public consultandoSalaVirtual = signal<boolean>(false);
  public generacionVirtualActual = signal<boolean>(false);
  public dialogResultadosVirtuales = signal<boolean>(false);
  public evaluacionSeleccionadaResultados = signal<EvaluacionItemUI | null>(null);
  public resultadosVirtuales = signal<ResultadoVirtual[]>([]);
  public cargandoResultadosVirtuales = signal<boolean>(false);
  public dialogRestablecerSalaVirtual = signal<boolean>(false);
  public motivoRestablecimientoSalaVirtual = '';
  private rolVirtualVerificadoParaGenerar: string | null = null;
  private grupoSEAActualParaGenerar: string | null = null;

  // Sincronización de Calificaciones Teóricas con SEA (SISA)
  public dialogSincronizarSea = signal<boolean>(false);
  public reporteSincronizacion = signal<SincronizacionNotasSeaReporte | null>(null);
  public cargandoSincronizacion = signal<boolean>(false);
  public enviandoSincronizacion = signal<boolean>(false);
  public evaluacionParaSincronizar = signal<EvaluacionItemUI | null>(null);

  // Indicador del banco cargado por evaluación.
  public estadoBancos = signal<Record<string, boolean>>({});

  // Lista viva de evaluaciones
  public evaluaciones = signal<EvaluacionItemUI[]>([]);

  // Calcula las variantes a partir de la nómina y el ratio institucional.
  public codigosSeleccionadosSegundaInstancia = signal<Set<string>>(new Set());
  public codigosYaGeneradosSegundaInstancia = signal<Set<string>>(new Set());
  public esSegundaInstanciaParametrizacion = computed(() =>
    this.resolverClaveParcial(this.evaluacionSeleccionadaParaParametrizar()?.tipo || '') === '2DA_INSTANCIA'
  );

  public toggleEstudianteSegundaInstancia(codigo: string): void {
    const limpio = String(codigo || '').trim();
    if (!limpio) return;
    this.codigosSeleccionadosSegundaInstancia.update(actual => {
      const siguiente = new Set(actual);
      if (siguiente.has(limpio)) siguiente.delete(limpio);
      else siguiente.add(limpio);
      return siguiente;
    });
  }

  public simulandoPagoSegundaInstancia = signal(false);
  public soloHabilitadosSegundaInstancia = signal(false);

  public estudiantesHabilitadosSegundaInstanciaCount = computed(() =>
    this.estudiantesInscritos().filter(e => e.secondInstance === true).length
  );

  public estudiantesVisiblesParametrizacion = computed(() => {
    const lista = this.estudiantesInscritos();
    if (this.esSegundaInstanciaParametrizacion() && this.soloHabilitadosSegundaInstancia()) {
      return lista.filter(e => e.secondInstance === true);
    }
    return lista;
  });

  public seleccionarTodosPendientesSegundaInstancia(): void {
    const yaGenerados = this.codigosYaGeneradosSegundaInstancia();
    const habilitadosPendientes = this.estudiantesVisiblesParametrizacion()
      .filter(e => {
        const c = String(e.codigo || '').trim();
        return c && e.secondInstance === true && !yaGenerados.has(c);
      })
      .map(e => String(e.codigo || '').trim());
    this.codigosSeleccionadosSegundaInstancia.set(new Set(habilitadosPendientes));
  }

  public simularPagoSegundaInstanciaLocal(): void {
    const item = this.evaluacionSeleccionadaParaParametrizar();
    const groupId = this.grupoSEAActualParaGenerar || item?.seaGroupId;
    if (!groupId || this.simulandoPagoSegundaInstancia()) return;

    const yaGenerados = this.codigosYaGeneradosSegundaInstancia();
    const candidato = this.estudiantesInscritos().find(e => {
      const c = String(e.codigo || '').trim();
      return c && !yaGenerados.has(c) && !e.secondInstance;
    }) || this.estudiantesInscritos().find(e => {
      const c = String(e.codigo || '').trim();
      return c && !e.secondInstance;
    });
    if (!candidato) {
      this._mostrarToast('Todos los estudiantes del grupo ya figuran como habilitados para 2da Instancia.', 'info');
      return;
    }

    const codigo = String(candidato.codigo || '').trim();
    this.simulandoPagoSegundaInstancia.set(true);
    this._gateway.simularHabilitacionSegundaInstancia(groupId, codigo).subscribe({
      next: () => {
        this.simulandoPagoSegundaInstancia.set(false);
        this.estudiantesInscritos.update(lista => lista.map(e =>
          String(e.codigo || '').trim() === codigo ? { ...e, secondInstance: true } : e
        ));
        this.codigosSeleccionadosSegundaInstancia.update(prev => {
          const next = new Set(prev);
          next.add(codigo);
          return next;
        });
        this._mostrarToast(
          `Pago 2da Instancia simulado para [${codigo}] ${candidato.nombres}. Seleccionado para generar su variante.`,
          'success'
        );
      },
      error: err => {
        this.simulandoPagoSegundaInstancia.set(false);
        const msg = err?.error?.message || err?.message || 'No se pudo simular la habilitación de 2da Instancia.';
        this._mostrarToast(msg, 'error');
      }
    });
  }

  public limpiarSeleccionSegundaInstancia(): void {
    this.codigosSeleccionadosSegundaInstancia.set(new Set());
  }

  public variantesCalculadas = computed(() => {
    const totalEst = this.esSegundaInstanciaParametrizacion()
      ? this.codigosSeleccionadosSegundaInstancia().size
      : this.estudiantesInscritos().length;
    const ratio = this.ratioEstudiantesPorVariante() || 5;
    if (totalEst <= 0) return 1;
    let num = Math.max(1, Math.floor(totalEst / ratio + 0.5));
    if (totalEst > ratio && num === 1) num = 2;
    return Math.max(Math.min(num, 702), 1);
  });

  public onRatioEstudiantesPorVarianteChange(event: Event): void {
    const valor = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(valor)) {
      this.ratioEstudiantesPorVariante.set(Math.min(30, Math.max(1, Math.trunc(valor))));
    }
  }

  public cambiarRatioPorVariante(delta: number): void {
    const actual = this.ratioEstudiantesPorVariante() || 5;
    this.ratioEstudiantesPorVariante.set(Math.min(30, Math.max(1, actual + delta)));
  }

  private _normalizar(texto: string): string {
    if (!texto) return '';
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  public evaluacionesFiltradas = computed(() => {
    this.filtrosActualizados();
    let list = this.evaluaciones();
    const query = this._normalizar(this.busquedaTexto);
    const estados = this.estadosSeleccionados();

    if (this.filtroParcial !== 'Todos') {
      list = list.filter(e => e.tipo === this.filtroParcial);
    }

    if (this.filtroModalidad !== 'Todos') {
      list = list.filter(e => {
        const modalidad = e.modalidad || (e.conCartilla ? 'PRESENCIAL_CARTILLA' : 'PRESENCIAL_SIN_CARTILLA');
        return modalidad === this.filtroModalidad;
      });
    }

    if (estados.length > 0) {
      list = list.filter(e => estados.includes(e.estado));
    }

    if (this.soloConRezagados()) {
      list = list.filter(e => e.tieneRezagados === true);
    }

    if (this.soloConAgendaReprogramada()) {
      list = list.filter(e => (e.cantidadReprogramadosAgendados || 0) > 0);
    }

    if (this.filtroFechaInicio || this.filtroFechaFin) {
      list = list.filter(e => {
        const fechaOriginalEnRango = !e.fecha
          || ((!this.filtroFechaInicio || e.fecha >= this.filtroFechaInicio)
              && (!this.filtroFechaFin || e.fecha <= this.filtroFechaFin));
        if (fechaOriginalEnRango) return true;
        return (e.reprogramacionesAgendadas || []).some((ag: any) =>
          (ag.estado === 'PROGRAMADO' || ag.estado === 'GENERADO')
          && ag.fechaReprogramada
          && (!this.filtroFechaInicio || ag.fechaReprogramada >= this.filtroFechaInicio)
          && (!this.filtroFechaFin || ag.fechaReprogramada <= this.filtroFechaFin)
        );
      });
    }

    if (query) {
      list = list.filter(e => 
        this._normalizar(e.materia).includes(query) ||
        this._normalizar(e.codigo).includes(query) ||
        this._normalizar(e.docenteNombre).includes(query) ||
        this._normalizar(e.aula).includes(query) ||
        this._normalizar(e.grupo).includes(query)
      );
    }

    const columna = this.columnaOrden();
    const factor = this.direccionOrden() === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const comparacion = this.compararPorColumna(a, b, columna);
      return comparacion !== 0 ? comparacion * factor : this.compararOrdenPredeterminado(a, b);
    });
  });

  public ordenarPor(columna: ColumnaOrdenEvaluaciones): void {
    if (this.columnaOrden() === columna) {
      this.direccionOrden.update(direccion => direccion === 'asc' ? 'desc' : 'asc');
      return;
    }
    this.columnaOrden.set(columna);
    this.direccionOrden.set('asc');
  }

  public atributoOrden(columna: ColumnaOrdenEvaluaciones): string {
    if (this.columnaOrden() !== columna) return 'none';
    return this.direccionOrden() === 'asc' ? 'ascending' : 'descending';
  }

  public tituloOrden(columna: ColumnaOrdenEvaluaciones): string {
    const nombre = this.nombreColumnaOrden(columna);
    if (this.columnaOrden() !== columna) return `Ordenar ${nombre} de forma ascendente`;
    return `Ordenar ${nombre} de forma ${this.direccionOrden() === 'asc' ? 'descendente' : 'ascendente'}`;
  }

  public iconoOrden(columna: ColumnaOrdenEvaluaciones): string {
    if (this.columnaOrden() !== columna) return 'pi text-[10px] pi-sort-alt text-muted-foreground';
    return this.direccionOrden() === 'asc'
      ? 'pi text-[10px] pi-sort-amount-up text-primary'
      : 'pi text-[10px] pi-sort-amount-down text-primary';
  }

  private nombreColumnaOrden(columna: ColumnaOrdenEvaluaciones): string {
    return ({ materia: 'materia y grupo', docente: 'docente', parcial: 'parcial', fechaHora: 'fecha y hora', modalidad: 'modalidad', etapa: 'flujo de estados' } as Record<ColumnaOrdenEvaluaciones, string>)[columna];
  }

  private compararPorColumna(a: EvaluacionItemUI, b: EvaluacionItemUI, columna: ColumnaOrdenEvaluaciones): number {
    if (columna === 'fechaHora') {
      const fecha = (a.fecha || '').localeCompare(b.fecha || '');
      return fecha !== 0 ? fecha : this.compararHoraEvaluacion(a, b);
    }
    if (columna === 'materia') {
      return `${a.codigo} ${a.materia} ${a.grupo}`.localeCompare(`${b.codigo} ${b.materia} ${b.grupo}`, 'es', { numeric: true, sensitivity: 'base' });
    }
    if (columna === 'docente') return (a.docenteNombre || '').localeCompare(b.docenteNombre || '', 'es', { sensitivity: 'base' });
    if (columna === 'parcial') return this.valorTipoEvaluacion(a.tipo) - this.valorTipoEvaluacion(b.tipo);
    if (columna === 'modalidad') return this.textoModalidad(a).localeCompare(this.textoModalidad(b), 'es', { sensitivity: 'base' });
    return (a.etapa || '').localeCompare(b.etapa || '', 'es', { sensitivity: 'base' });
  }

  private compararOrdenPredeterminado(a: EvaluacionItemUI, b: EvaluacionItemUI): number {
    const fecha = (a.fecha || '').localeCompare(b.fecha || '');
    if (fecha !== 0) return fecha;
    const hora = this.compararHoraEvaluacion(a, b);
    if (hora !== 0) return hora;
    const codigo = a.codigo.localeCompare(b.codigo, 'es', { numeric: true, sensitivity: 'base' });
    if (codigo !== 0) return codigo;
    const grupo = a.grupo.localeCompare(b.grupo, 'es', { numeric: true, sensitivity: 'base' });
    if (grupo !== 0) return grupo;
    const tipo = this.valorTipoEvaluacion(a.tipo) - this.valorTipoEvaluacion(b.tipo);
    return tipo !== 0 ? tipo : (a.version || 1) - (b.version || 1);
  }

  private valorTipoEvaluacion(tipo: string): number {
    return ({ '1er Parcial': 1, '2do Parcial': 2, Final: 3, '2da Instancia': 4 } as Record<string, number>)[tipo] || 99;
  }

  private textoModalidad(item: EvaluacionItemUI): string {
    return item.modalidad || (item.conCartilla ? 'PRESENCIAL_CARTILLA' : 'PRESENCIAL_SIN_CARTILLA');
  }

  private compararHoraEvaluacion(a: EvaluacionItemUI, b: EvaluacionItemUI): number {
    return this.valorHoraEvaluacion(a) - this.valorHoraEvaluacion(b);
  }

  private valorHoraEvaluacion(item: EvaluacionItemUI): number {
    const textoHora = String(item.hora || item.horario || '');
    const coincidencia = textoHora.match(/(\d{1,2}):(\d{2})/);
    if (!coincidencia) return Number.MAX_SAFE_INTEGER;
    return Number(coincidencia[1]) * 60 + Number(coincidencia[2]);
  }

  public ngOnInit(): void {
    this.ratioEstudiantesPorVariante.set(
      this._configuracionEvaluaciones.configuracion().ratioEstudiantesPorVariante
    );
    this.duracionExamenVirtualMinutos.set(
      this._configuracionEvaluaciones.configuracion().duracionExamenVirtualMinutos || 45
    );
    this._configuracionEvaluaciones.cargar().subscribe({
      next: configuracion => {
        this.ratioEstudiantesPorVariante.set(configuracion.ratioEstudiantesPorVariante);
        this.duracionExamenVirtualMinutos.set(configuracion.duracionExamenVirtualMinutos || 45);
        if (configuracion?.examenEnCurso) {
          this.filtroParcial = this._configuracionEvaluaciones.resolverParcialDisplayCorto(configuracion.examenEnCurso);
          this.actualizarFiltros();
        }
      },
      error: () => {
        this.ratioEstudiantesPorVariante.set(5);
        this.duracionExamenVirtualMinutos.set(45);
      }
    });
    this._cargarSedes();
  }

  public abrirSupervisionCola(): void {
    this.dialogSupervisionCola.set(true);
    this.refrescarCola();
  }

  public cerrarSupervisionCola(): void {
    this.dialogSupervisionCola.set(false);
  }

  public refrescarCola(): void {
    this.cargandoCola.set(true);
    this.errorCola.set(null);
    this._generacionTypst.consultarCola().subscribe({
      next: cola => {
        this.colaGeneracion.set(cola);
        this.cargandoCola.set(false);
      },
      error: err => {
        this.cargandoCola.set(false);
        this.errorCola.set(err?.error?.message || 'No se pudo consultar la cola de generación.');
      }
    });
  }

  public onSedeChange(sedeCode: string): void {
    const sede = this.sedes().find(s => s.code === sedeCode);
    if (sede) {
      this.sedeSeleccionada.set(sede);
      this._cargarCarreras(sede.code);
    }
  }

  public onCarreraChange(careerCode: string): void {
    if (this.puedeListarTodasLasCarreras() && careerCode === this.carreraTodasCodigo) {
      this.todasCarrerasSeleccionadas.set(true);
      this.carreraSeleccionada.set(null);
      this._cargarEvaluaciones();
      return;
    }
    this.todasCarrerasSeleccionadas.set(false);
    const carrera = this.carreras().find(c => c.careerCode === careerCode);
    if (carrera) {
      this.carreraSeleccionada.set(carrera);
      this._cargarEvaluaciones();
    }
  }

  private _cargarSedes(): void {
    this.cargando.set(true);
    this._gateway.getBranchOffices().subscribe({
      next: sedes => {
        this.sedes.set(sedes);
        if (this.esEvaluacionesPorCampus()) {
          this._cargarCampus(sedes);
          return;
        }
        const sedeInicial = this._gateway.resolverSedeInicial(sedes);
        if (sedeInicial) {
          this.sedeSeleccionada.set(sedeInicial);
          this._cargarCarreras(sedeInicial.code);
        }
      },
      error: () => this.cargando.set(false)
    });
  }

  private _cargarCampus(sedes: BranchOffice[]): void {
    this.cargandoCampus.set(true);
    if (!sedes.length) {
      this.campuses.set([]);
      this.campusSeleccionado.set(null);
      this.cargandoCampus.set(false);
      this.cargando.set(false);
      return;
    }

    forkJoin(sedes.map(sede => this._gateway.getCampuses(sede.branchOfficeId).pipe(
      catchError(() => of([] as Campus[])),
      map(campuses => campuses.map(campus => ({ ...campus, branchOfficeCode: sede.code })))
    ))).subscribe({
      next: listas => {
        const unicos = new Map<string, CampusDisponible>();
        listas.flat().forEach(campus => unicos.set(this.campusKey(campus), campus));
        const disponibles = [...unicos.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
        this.campuses.set(disponibles);
        this.cargandoCampus.set(false);
        this.cargando.set(false);

        const campusInicial = disponibles[0] || null;
        this.campusSeleccionado.set(campusInicial);
        if (campusInicial) {
          this.sedeSeleccionada.set(
            sedes.find(sede => sede.code === campusInicial.branchOfficeCode) || null
          );
          this._cargarCarreras(campusInicial.branchOfficeCode);
        } else {
          this.carreraSeleccionada.set(null);
          this.evaluaciones.set([]);
        }
      },
      error: () => {
        this.campuses.set([]);
        this.campusSeleccionado.set(null);
        this.cargandoCampus.set(false);
        this.cargando.set(false);
      }
    });
  }

  private _cargarCarreras(branchCode: string): void {
    this.cargandoCarreras.set(true);
    const campus = this.campusSeleccionado();
    const carrerasCatalogo$ = this._gateway.getCareers(branchCode);
    const carrerasCampus$ = this.esEvaluacionesPorCampus() && campus
      ? this._rolService.listar(branchCode).pipe(
        catchError(() => of([] as RolExamenResponse[]))
      )
      : of([] as RolExamenResponse[]);
    const carrerasAsignadas$ = this.esEvaluacionesPorCampus() && campus
      ? this._campusCarreras.listarRemoto({
        sedeCodigo: branchCode,
        campusId: campus.campusId,
        campusCodigo: campus.code,
        campusNombre: campus.name
      }).pipe(catchError(() => of([] as CarreraCampusAsignada[])))
      : of([] as CarreraCampusAsignada[]);

    forkJoin({ carreras: carrerasCatalogo$, rolesCampus: carrerasCampus$, carrerasAsignadas: carrerasAsignadas$ }).subscribe({
      next: ({ carreras, rolesCampus, carrerasAsignadas }) => {
        const carrerasVisibles = this.esEvaluacionesPorCampus() && campus
          ? this.carrerasDelCampus(carreras, rolesCampus, campus, carrerasAsignadas)
          : carreras;
        this.carreras.set(carrerasVisibles);
        this.cargandoCarreras.set(false);
        if (carrerasVisibles.length > 0) {
          if (this.puedeListarTodasLasCarreras()) {
            this.todasCarrerasSeleccionadas.set(true);
            this.carreraSeleccionada.set(null);
          } else {
            this.todasCarrerasSeleccionadas.set(false);
            this.carreraSeleccionada.set(carreras[0]);
          }
          this._cargarEvaluaciones();
        } else {
          this.todasCarrerasSeleccionadas.set(false);
          this.carreraSeleccionada.set(null);
          this.evaluaciones.set([]);
          this.cargando.set(false);
        }
      },
      error: () => {
        this.cargandoCarreras.set(false);
        this.cargando.set(false);
      }
    });
  }

  private carrerasDelCampus(
    catalogo: Career[],
    rolesSede: RolExamenResponse[],
    campus: CampusDisponible,
    carrerasAsignadas: CarreraCampusAsignada[]
  ): Career[] {
    const carrerasCatalogo = new Map(catalogo.map(carrera => [carrera.careerCode.toUpperCase(), carrera]));
    // La configuración oficial vive en el servidor. El almacenamiento local
    // solo conserva caché y no debe volver a habilitar asignaciones obsoletas.
    const carrerasConfiguradas = carrerasAsignadas;
    if (carrerasConfiguradas.length) {
      return carrerasConfiguradas
        .map(carrera => carrerasCatalogo.get(carrera.codigo.toUpperCase()))
        .filter((carrera): carrera is Career => !!carrera)
        .sort((a, b) => a.careerName.localeCompare(b.careerName, 'es'));
    }
    const rolesCampus = rolesSede.filter(rol => this.campusCoincide(rol, campus));
    const codigosCampus = new Set(
      rolesCampus
        .map(rol => rol.carreraCodigo?.trim().toUpperCase())
        .filter((codigo): codigo is string => !!codigo)
    );

    // El catálogo SEA está organizado por sede. Para un campus, el conjunto
    // correcto es el de las carreras que tienen evaluaciones registradas en
    // ese campus; luego se conservan sus nombres oficiales de SEA.
    if (!codigosCampus.size) return [];
    return [...codigosCampus]
      .map(codigo => carrerasCatalogo.get(codigo))
      .filter((carrera): carrera is Career => !!carrera)
      .sort((a, b) => a.careerName.localeCompare(b.careerName, 'es'));
  }

  private campusCoincide(rol: RolExamenResponse, campus: CampusDisponible): boolean {
    const normalizarCampus = (valor: unknown): string => this._normalizar(String(valor ?? ''))
      .replace(/^campus\s+/, '');
    const campusSeleccionado = new Set([
      campus.name,
      campus.code,
      campus.campusId
    ].map(normalizarCampus).filter(Boolean));
    const campusDelRol = normalizarCampus(rol.campus);
    return !!campusDelRol && campusSeleccionado.has(campusDelRol);
  }

  private _cargarEvaluaciones(): void {
    const sede = this.sedeSeleccionada();
    const carrera = this.carreraSeleccionada();
    const campus = this.campusSeleccionado();
    const todasCarreras = this.puedeListarTodasLasCarreras() && this.todasCarrerasSeleccionadas();
    const todosCampuses = this.todosCampusesSeleccionados();
    if (!sede || (!carrera && !todasCarreras) || (this.esEvaluacionesPorCampus() && !campus && !todosCampuses)) return;

    this.cargando.set(true);

    this._rolService.listar(
      sede.code,
      todasCarreras ? undefined : carrera?.careerCode,
      this.esEvaluacionesPorCampus() && !todosCampuses ? campus?.name : undefined
    ).subscribe({
      next: roles => {
        const uiList: EvaluacionItemUI[] = roles.map(rol => this._mapearRolResponseA_UI(rol));
        this.evaluaciones.set(uiList);
        this._cargarEstadoMarcas(uiList);
        this._cargarEstadoBancos(uiList);
        this.cargando.set(false);
      },
      error: err => {
        console.error('Error cargando evaluaciones desde backend:', err);
        this._mostrarToast('Error al cargar evaluaciones desde el servidor.', 'error');
        this.evaluaciones.set([]);
        this.cargando.set(false);
      }
    });
  }

  private _mapearRolResponseA_UI(rol: RolExamenResponse): EvaluacionItemUI {
    const modalidad = this._normalizarModalidad(rol.modalidad);
    const conCartilla = modalidad === 'PRESENCIAL_CARTILLA';
    const etapaMapeada = this._mapearEtapa(rol.estadoFlujo);
    const registroAnterior = this.evaluaciones().find(item => item.id === rol.id);
    // Para evaluaciones virtuales: si ya cuenta con variantes generadas o se
    // encuentra en GENERADO, operativamente se ubica en 'Generado' (Sala Virtual).
    const etapa = modalidad === 'VIRTUAL' && (etapaMapeada === 'Generado' || (etapaMapeada === 'Validado' && (rol.variantesGeneradasCount || 0) > 0))
      ? 'Generado'
      : etapaMapeada;

    return {
      id: rol.id,
      seaGroupId: rol.seaGroupId,
      seaSyllabusCourseId: rol.seaSyllabusCourseId,
      sedeCode: rol.sedeCodigo,
      careerCode: rol.carreraCodigo,
      carreraNombre: rol.carreraNombre,
      codigo: rol.materiaCodigo,
      materia: rol.materiaNombre,
      semestre: rol.semestre,
      grupo: rol.grupo,
      tipoClase: rol.tipoClase,
      // Algunas acciones devuelven una representación mínima del rol. Si el
      // backend no incluye el docente en esa respuesta, conservar el dato que
      // ya estaba visible en la lista hasta la siguiente sincronización.
      docenteNombre: rol.docenteNombre || registroAnterior?.docenteNombre || '',
      docenteCI: rol.docenteCi || registroAnterior?.docenteCI || '',
      tipo: rol.tipoParcial as RolExamenPersistedItem['tipo'],
      version: rol.version || 1,
      estado: rol.estadoFlujo as RolExamenPersistedItem['estado'],
      conCartilla,
      modalidad,
      semana: rol.semana,
      dia: rol.dia,
      fecha: rol.fecha,
      fechaDisplay: rol.fechaDisplay,
      horario: rol.horario,
      aula: rol.aula,
      campus: rol.campus,
      estudiantesInscritosCount: rol.estudiantesInscritosCount,
      hashEncriptacion: rol.hashEncriptacion,
      fechaValidacion: rol.fechaValidacion,
      etapa,
      hora: rol.horario.split('-')[0]?.trim() || '08:15',
      variantesGeneradas: rol.variantesGeneradasCount,
      bancoPreguntasCargado: rol.bancoPreguntasCargado,
      requiereVerificacion: rol.requiereVerificacion,
      estadoVerificacion: rol.estadoVerificacion,
      origenBancoSegundaInstancia: rol.origenBancoSegundaInstancia,
      puedeAutoHeredarFinal: rol.puedeAutoHeredarFinal,
      cantidadDevoluciones: rol.cantidadDevoluciones,
      verificadoPor: rol.verificadoPor,
      fechaVerificacion: rol.fechaVerificacion,
      fueRestablecido: rol.fueRestablecido,
      estadoPrevioRestablecimiento: rol.estadoPrevioRestablecimiento as EtapaEvaluacion,
      motivoRestablecimiento: rol.motivoRestablecimiento,
      fechaRestablecimiento: rol.fechaRestablecimiento,
      snapshotEntregaEstudiantesJson: rol.snapshotEntregaEstudiantesJson,
      conciliacionDevolucionJson: rol.conciliacionDevolucionJson,
      cantidadRezagados: rol.cantidadRezagados ?? 0,
      tieneRezagados: rol.tieneRezagados === true,
      cantidadReprogramadosAgendados: rol.cantidadReprogramadosAgendados ?? 0,
      proximaFechaReprogramada: rol.proximaFechaReprogramada,
      proximoHorarioReprogramado: rol.proximoHorarioReprogramado,
      reprogramacionesAgendadas: rol.reprogramacionesAgendadas ?? []
    };
  }

  private _normalizarModalidad(valor: unknown): 'PRESENCIAL_CARTILLA' | 'PRESENCIAL_SIN_CARTILLA' | 'VIRTUAL' {
    const modalidad = String(valor ?? '').trim().toUpperCase();
    if (modalidad === 'VIRTUAL') return 'VIRTUAL';
    if (modalidad === 'PRESENCIAL_SIN_CARTILLA' || modalidad === 'SIN_CARTILLA') {
      return 'PRESENCIAL_SIN_CARTILLA';
    }
    return 'PRESENCIAL_CARTILLA';
  }

  private _mapearEtapa(estado: string): EtapaEvaluacion {
    switch (estado?.toUpperCase()) {
      case 'VALIDADO': return 'Validado';
      case 'GENERADO': return 'Generado';
      case 'IMPRESO': return 'Impreso';
      case 'ENTREGADO': return 'Entregado';
      case 'DEVUELTO': return 'Devuelto';
      case 'PENDIENTE_NOTAS': return 'Pendiente de notas';
      case 'CALIFICADO': return 'Calificado';
      case 'CONFIRMADO': return 'Confirmado';
      default: return 'Programado';
    }
  }

  public puedeRestablecer(item: EvaluacionItemUI): boolean {
    if (this.esConsultaAcademica()) return false;
    if (item.modalidad === 'VIRTUAL') {
      return ['Generado', 'Calificado'].includes(item.etapa);
    }
    return ['Generado', 'Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado']
      .includes(item.etapa);
  }

  public puedeRestaurar(item: EvaluacionItemUI): boolean {
    if (this.esConsultaAcademica()) return false;
    return item.etapa === 'Validado' && !!item.fueRestablecido;
  }

  /**
   * Anticipa en la interfaz las ventanas que el backend ya valida para
   * PERSONAL_EVALUACIONES. La hora oficial continúa siendo la del servidor.
   */
  public politicaTemporalBloqueada(item: EvaluacionItemUI, pasoKey: EtapaEvaluacion): boolean {
    if (this.esAdministradorSistema()) return false;
    if (item.modalidad === 'VIRTUAL' || !['Generado', 'Entregado', 'Devuelto'].includes(pasoKey)) return false;
    const inicio = this.inicioExamenLocal(item);
    if (!inicio) return true;
    const configuracion = this._configuracionEvaluaciones.configuracion();
    const ahora = new Date();
    if (pasoKey === 'Generado') {
      if (!this.esPersonalEvaluaciones()) return false;
      const habilitadoDesde = new Date(inicio.getTime() - (configuracion.horasAntesGeneracion || 0) * 60 * 60 * 1000);
      return ahora < habilitadoDesde;
    }
    if (pasoKey === 'Entregado') {
      if (!this.esPersonalEvaluaciones()) return false;
      const habilitadoDesde = new Date(inicio.getTime() - (configuracion.minutosAntesEntrega || 0) * 60 * 1000);
      return ahora < habilitadoDesde;
    }
    if (pasoKey === 'Devuelto') {
      const minutos = configuracion.minutosMinimosDevolucion ?? 45;
      const habilitadoDesde = new Date(inicio.getTime() + minutos * 60 * 1000);
      return ahora < habilitadoDesde;
    }
    return false;
  }

  public mensajePoliticaTemporal(item: EvaluacionItemUI, pasoKey: EtapaEvaluacion): string {
    const inicio = this.inicioExamenLocal(item);
    if (!inicio) return 'No se puede aplicar la ventana cronológica porque el examen no tiene fecha y hora válidas.';
    const configuracion = this._configuracionEvaluaciones.configuracion();
    if (pasoKey === 'Devuelto') {
      const minutos = configuracion.minutosMinimosDevolucion ?? 45;
      const habilitadoDesde = new Date(inicio.getTime() + minutos * 60 * 1000);
      const fecha = new Intl.DateTimeFormat('es-BO', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(habilitadoDesde);
      return `La devolución se habilita desde ${fecha} (${minutos} min mínimos de desarrollo del examen).`;
    }
    const habilitadoDesde = pasoKey === 'Generado'
      ? new Date(inicio.getTime() - (configuracion.horasAntesGeneracion || 0) * 60 * 60 * 1000)
      : new Date(inicio.getTime() - (configuracion.minutosAntesEntrega || 0) * 60 * 1000);
    const fecha = new Intl.DateTimeFormat('es-BO', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(habilitadoDesde);
    return pasoKey === 'Generado'
      ? `La generación se habilita desde ${fecha}, según el parámetro de anticipación configurado.`
      : `La entrega se habilita desde ${fecha}, según el parámetro de anticipación configurado.`;
  }

  private inicioExamenLocal(item: EvaluacionItemUI): Date | null {
    const fecha = String(item.fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const hora = String(item.horario || item.hora || '').match(/(\d{1,2}):(\d{2})/);
    if (!fecha || !hora) return null;
    const resultado = new Date(
      Number(fecha[1]), Number(fecha[2]) - 1, Number(fecha[3]), Number(hora[1]), Number(hora[2]), 0, 0
    );
    return Number.isNaN(resultado.getTime()) ? null : resultado;
  }

  public puedeMostrarNotasDocente(item: EvaluacionItemUI): boolean {
    return !this.esConsultaAcademica() && item.modalidad === 'PRESENCIAL_SIN_CARTILLA'
      && ['Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado', 'Confirmado'].includes(item.etapa);
  }

  public puedeEditarNotasDocente(item: EvaluacionItemUI | null | undefined): boolean {
    if (!item) return false;
    return item.modalidad === 'PRESENCIAL_SIN_CARTILLA'
      && ['Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas'].includes(item.etapa);
  }

  public puedeMostrarDocumento(item: EvaluacionItemUI): boolean {
    if (this.esConsultaAcademica() || item.modalidad === 'VIRTUAL') return false;
    return ['Generado', 'Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado']
      .includes(item.etapa);
  }

  public puedeGestionarCartillas(item: EvaluacionItemUI): boolean {
    if (this.esConsultaAcademica() || item.modalidad === 'VIRTUAL') return false;
    // Administrador y Responsable de evaluaciones siempre tienen habilitado marcas y lista indistintamente del estado
    if (this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones()) {
      return true;
    }
    return ['Programado', 'Validado', 'Generado', 'Impreso'].includes(item.etapa);
  }

  public puedeMostrarConfiguracion(item: EvaluacionItemUI): boolean {
    return !this.esConsultaAcademica() && (item.modalidad === 'VIRTUAL'
      ? ['Validado', 'Generado', 'Calificado'].includes(item.etapa)
      : ['Generado', 'Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado'].includes(item.etapa));
  }

  public puedeMostrarPatronCalificado(item: EvaluacionItemUI): boolean {
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones())
      && !this.esConsultaAcademica()
      && item.modalidad !== 'PRESENCIAL_SIN_CARTILLA'
      && ['Devuelto', 'Pendiente de notas', 'Calificado', 'Confirmado'].includes(item.etapa);
  }

  public puedeMostrarNotas(item: EvaluacionItemUI): boolean {
    return !this.esConsultaAcademica() && item.modalidad === 'PRESENCIAL_CARTILLA' && ['Pendiente de notas', 'Calificado', 'Confirmado'].includes(item.etapa);
  }

  public puedeRecalificar(item: EvaluacionItemUI | null | undefined): boolean {
    if (!item) return false;
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones())
      && !this.esConsultaAcademica()
      && item.modalidad === 'PRESENCIAL_CARTILLA'
      && ['Calificado', 'Confirmado'].includes(item.etapa);
  }

  public puedeMostrarResultadosVirtuales(item: EvaluacionItemUI): boolean {
    return !this.esConsultaAcademica() && item.modalidad === 'VIRTUAL' && item.etapa === 'Calificado';
  }

  public marcaImpresa(item: EvaluacionItemUI): boolean {
    return this.estadoMarcas()[item.id] === 'IMPRESO';
  }

  public textoEstadoMarcas(item: EvaluacionItemUI): string {
    return this.textoEstadoImpresion(this.estadoMarcas()[item.id]);
  }

  public textoEstadoLista(item: EvaluacionItemUI): string {
    return this.textoEstadoImpresion(this.estadoListas()[item.id]);
  }

  public textoEstadoImpresion(estado?: string): string {
    if (estado === 'IMPRESO') return 'Impresa';
    if (estado === 'PENDIENTE') return 'Pendiente';
    return 'Consultando…';
  }

  public cartillasListasParaEntrega(item: EvaluacionItemUI): boolean {
    if (item.modalidad !== 'PRESENCIAL_CARTILLA') return true;
    return this.estadoMarcas()[item.id] === 'IMPRESO'
      && this.estadoListas()[item.id] === 'IMPRESO';
  }

  public pasoBloqueadoPorCartillas(item: EvaluacionItemUI, pasoKey: EtapaEvaluacion): boolean {
    return item.modalidad === 'PRESENCIAL_CARTILLA'
      && item.etapa === 'Impreso'
      && pasoKey === 'Entregado'
      && !this.cartillasListasParaEntrega(item);
  }

  public bancoPreguntasCargado(item: EvaluacionItemUI): boolean {
    return item.bancoPreguntasCargado === true || this.estadoBancos()[item.id] === true;
  }

  private _cargarEstadoBancos(items: EvaluacionItemUI[]): void {
    const estadosIniciales: Record<string, boolean> = {};
    items.forEach(item => {
      if (item.bancoPreguntasCargado !== undefined) {
        estadosIniciales[item.id] = item.bancoPreguntasCargado;
      }
    });
    this.estadoBancos.set(estadosIniciales);
    if (items.length === 0) return;

    const itemsSinIndicador = items.filter(item => item.bancoPreguntasCargado === undefined);
    if (itemsSinIndicador.length === 0) return;

    const consultas = itemsSinIndicador.map(item => this._bancoService.obtenerPorRol(item.id).pipe(
      catchError(() => of(null))
    ));
    forkJoin(consultas).subscribe(bancos => {
      const estados: Record<string, boolean> = { ...this.estadoBancos() };
      bancos.forEach((banco, indice) => {
        estados[itemsSinIndicador[indice].id] = banco !== null;
      });
      this.estadoBancos.set(estados);
    });
  }

  private _cargarEstadoMarcas(items: EvaluacionItemUI[]): void {
    const marcasIniciales: Record<string, string> = { ...this.estadoMarcas() };
    const listasIniciales: Record<string, string> = { ...this.estadoListas() };

    // 1. Optimización instantánea: los exámenes que ya pasaron de 'Impreso' (Entregado, Devuelto, etc.)
    //    ya tienen sus cartillas y listas impresas y confirmadas por definición. Cero llamadas HTTP.
    items.forEach(item => {
      if (item.modalidad === 'PRESENCIAL_CARTILLA') {
        if (['Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado', 'Confirmado'].includes(item.etapa)) {
          marcasIniciales[item.id] = 'IMPRESO';
          listasIniciales[item.id] = 'IMPRESO';
        }
      }
    });
    this.estadoMarcas.set(marcasIniciales);
    this.estadoListas.set(listasIniciales);

    // 2. Filtrar únicamente las evaluaciones activas que realmente requieren consultar el estado:
    //    - Modalidad PRESENCIAL_CARTILLA
    //    - En etapa 'Impreso' o 'Generado'
    //    - Que no hayan sido marcadas ya como IMPRESO en memoria
    const itemsAConsultar = items.filter(item =>
      item.modalidad === 'PRESENCIAL_CARTILLA' &&
      (item.etapa === 'Impreso' || item.etapa === 'Generado') &&
      marcasIniciales[item.id] !== 'IMPRESO' &&
      this.puedeGestionarCartillas(item)
    );

    if (itemsAConsultar.length === 0) return;

    // 3. Consultar en lotes pequeños (chunks de a 6) para respetar los límites de conexiones concurrentes del navegador
    const chunkSize = 6;
    for (let i = 0; i < itemsAConsultar.length; i += chunkSize) {
      const chunk = itemsAConsultar.slice(i, i + chunkSize);
      window.setTimeout(() => {
        chunk.forEach(item => {
          this._cartillasOmr.obtenerPreparacion(item.id).subscribe({
            next: preparacion => {
              this.estadoMarcas.update(estados => ({
                ...estados,
                [item.id]: preparacion.estadoImpresion
              }));
              this.estadoListas.update(estados => ({
                ...estados,
                [item.id]: preparacion.estadoImpresionLista
              }));
            },
            error: () => {
              this.estadoMarcas.update(estados => ({
                ...estados,
                [item.id]: 'SIN_GENERAR'
              }));
              this.estadoListas.update(estados => ({
                ...estados,
                [item.id]: 'SIN_GENERAR'
              }));
            }
          });
        });
      }, Math.floor(i / chunkSize) * 120);
    }
  }

  public abrirGestionCartillas(item: EvaluacionItemUI): void {
    if (!this.puedeGestionarCartillas(item)) return;
    this.limpiarSeleccionRezagados();
    this.pdfRezagadosGeneradoPath.set(null);
    this.rezagadosCantidadVariantes.set(1);
    this.rezagadosCantidadPreguntas.set(this._resolverPreguntasPorDefectoParcial(item));
    this.evaluacionSeleccionadaCartillas.set(item);
    this.loteCartillasActual.set(null);
    this.cargandoCartillas.set(true);
    this._cartillasOmr.obtenerPreparacion(item.id).subscribe({
      next: preparacion => {
        this.loteCartillasActual.set(preparacion);
        this.estadoMarcas.update(estados => ({ ...estados, [item.id]: preparacion.estadoImpresion }));
        this.estadoListas.update(estados => ({ ...estados, [item.id]: preparacion.estadoImpresionLista }));
        this.aplicarSeleccionAgendadosRezagados(item, preparacion);
        this.cargandoCartillas.set(false);
      },
      error: () => {
        this.cargandoCartillas.set(false);
        this._mostrarToast('No se pudo consultar la nómina oficial para las marcas.', 'error');
      }
    });
  }

  public cerrarGestionCartillas(): void {
    this.limpiarSeleccionRezagados();
    this.pdfRezagadosGeneradoPath.set(null);
    this.evaluacionSeleccionadaCartillas.set(null);
    this.loteCartillasActual.set(null);
  }

  public imprimirCartillas(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || item.modalidad !== 'PRESENCIAL_CARTILLA' || this.generandoCartillas()) return;
    this.generandoCartillas.set(true);
    const ventana = window.open('', '_blank');
    this._cartillasOmr.imprimir(item.id).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        if (ventana) {
          ventana.location.href = url;
        } else {
          window.open(url, '_blank');
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.generandoCartillas.set(false);
        this._mostrarToast('Marcas OMR generadas. Puedes imprimirlas desde la ventana del PDF.');
      },
        error: err => {
          ventana?.close();
          this.generandoCartillas.set(false);
          this._mostrarToast(
            err?.error?.message || err?.error?.error || err?.message ||
            'No se pudo preparar el PDF de marcas.',
            'error'
          );
      }
    });
  }

  public imprimirCartillaEstudiante(estudiante: CartillaOmr): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || item.modalidad !== 'PRESENCIAL_CARTILLA' || this.generandoCartillas()) return;
    this.generandoCartillas.set(true);
    const ventana = window.open('', '_blank');
    this._cartillasOmr.imprimir(item.id, estudiante.codigoEstudiante).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        if (ventana) {
          ventana.location.href = url;
        } else {
          window.open(url, '_blank');
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.generandoCartillas.set(false);
        this._mostrarToast(`Marca OMR de [${estudiante.codigoEstudiante}] generada.`);
      },
      error: err => {
        ventana?.close();
        this.generandoCartillas.set(false);
        this._mostrarToast(
          err?.error?.message || err?.error?.error || err?.message ||
          'No se pudo preparar la marca OMR individual.',
          'error'
        );
      }
    });
  }

  public imprimirListaEstudiantes(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || this.generandoListaCartillas()) return;
    this.generandoListaCartillas.set(true);
    const ventana = window.open('', '_blank');
    this._cartillasOmr.imprimirLista(item.id).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        if (ventana) {
          ventana.location.href = url;
        } else {
          window.open(url, '_blank');
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.generandoListaCartillas.set(false);
        this._mostrarToast('Lista de estudiantes generada. Puedes imprimirla desde la ventana del PDF.');
      },
      error: err => {
        ventana?.close();
        this.generandoListaCartillas.set(false);
        this._mostrarToast(
          err?.error?.message || err?.error?.error || err?.message ||
          'No se pudo preparar el PDF de la lista de estudiantes.',
          'error'
        );
      }
    });
  }

  public confirmarImpresionCartillas(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item) return;
    this._cartillasOmr.marcarImpresoTemporal(item.id).subscribe({
      next: actualizado => {
        this.loteCartillasActual.set(actualizado);
        this.estadoMarcas.update(estados => ({ ...estados, [item.id]: actualizado.estadoImpresion }));
        this._mostrarToast('La impresión de marcas fue confirmada.');
      },
      error: () => this._mostrarToast('No se pudo confirmar la impresión de marcas.', 'error')
    });
  }

  public confirmarImpresionLista(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item) return;
    this._cartillasOmr.marcarListaImpresaTemporal(item.id).subscribe({
      next: actualizado => {
        this.loteCartillasActual.set(actualizado);
        this._mostrarToast('La impresión de la lista de estudiantes fue confirmada.');
        this.estadoListas.update(estados => ({ ...estados, [item.id]: actualizado.estadoImpresionLista }));
      },
      error: () => this._mostrarToast('No se pudo confirmar la impresión de la lista.', 'error')
    });
  }

  public sincronizarNominaOficial(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || this.sincronizandoNomina()) return;

    this.sincronizandoNomina.set(true);
    this._cartillasOmr.sincronizarNomina(item.id).subscribe({
      next: resp => {
        this.sincronizandoNomina.set(false);
        this.loteCartillasActual.set(resp.preparacion);
        if (resp.nuevosEstudiantes > 0) {
          this._mostrarToast(
            `Nómina sincronizada: ${resp.nuevosEstudiantes} nuevo(s) estudiante(s) incorporado(s) por toma de grupos tardía.`,
            'info'
          );
        } else {
          this._mostrarToast('La nómina ya se encuentra sincronizada con el Gateway institucional.', 'info');
        }
      },
      error: err => {
        this.sincronizandoNomina.set(false);
        const mensaje = err?.error?.message || err?.message || 'No se pudo sincronizar la nómina.';
        this._mostrarToast(mensaje, 'error');
      }
    });
  }

  public sincronizarNominaDesdeNotas(): void {
    const item = this.evaluacionSeleccionadaNotas();
    if (!item || this.sincronizandoNomina()) return;

    this.sincronizandoNomina.set(true);
    this._cartillasOmr.sincronizarNomina(item.id).subscribe({
      next: resp => {
        this.sincronizandoNomina.set(false);
        if (resp.nuevosEstudiantes > 0) {
          this._mostrarToast(
            `Nómina sincronizada: ${resp.nuevosEstudiantes} nuevo(s) estudiante(s) incorporado(s) por toma de grupos tardía.`,
            'info'
          );
        } else {
          this._mostrarToast('La nómina ya se encuentra sincronizada con el Gateway institucional.', 'info');
        }
        // Refrescar notas de la evaluación inmediatamente
        this._omrService.listarCalificaciones(item.id).subscribe({
          next: notas => this.notasOmr.set(notas)
        });
      },
      error: err => {
        this.sincronizandoNomina.set(false);
        const mensaje = err?.error?.message || err?.message || 'No se pudo sincronizar la nómina.';
        this._mostrarToast(mensaje, 'error');
      }
    });
  }

  public descargarExamenEstudiante(estudiante: CartillaOmr): void {
    if (estudiante.cuadernilloPdfPath) {
      window.open(this._urlArchivo(estudiante.cuadernilloPdfPath), '_blank');
      return;
    }
    // Si no tiene examen generado aún, abrir modal de generación individual
    this.abrirModalGenerarExamen(estudiante);
  }

  public abrirModalGenerarExamen(estudiante: CartillaOmr): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item) return;

    this.estudianteSeleccionadoParaExamen.set(estudiante);
    this.esModoNuevaVariante.set(false);
    this.varianteSeleccionada.set(estudiante.letraVariante || 'A');
    this.dialogGenerarExamenIndividual.set(true);

    this._cartillasOmr.obtenerVariantesDisponibles(item.id).subscribe({
      next: vars => {
        if (vars && vars.length > 0) {
          this.variantesDisponibles.set(vars);
          if (!this.esModoNuevaVariante()) {
            if (!this.varianteSeleccionada() || !vars.includes(this.varianteSeleccionada())) {
              this.varianteSeleccionada.set(vars[0]);
            }
          }
        }
      },
      error: () => this.variantesDisponibles.set(['A', 'B'])
    });
  }

  public seleccionarVarianteExistente(v: string): void {
    this.esModoNuevaVariante.set(false);
    this.varianteSeleccionada.set(v);
  }

  public seleccionarNuevaVariante(letra?: string): void {
    this.esModoNuevaVariante.set(true);
    this.varianteSeleccionada.set(letra || this.siguienteVarianteNueva());
  }

  public cerrarModalGenerarExamen(): void {
    if (this.generandoExamenIndividual()) return;
    this.dialogGenerarExamenIndividual.set(false);
    this.estudianteSeleccionadoParaExamen.set(null);
    this.esModoNuevaVariante.set(false);
  }

  public confirmarGeneracionExamenIndividual(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    const estudiante = this.estudianteSeleccionadoParaExamen();
    if (!item || !estudiante || this.generandoExamenIndividual()) return;

    this.generandoExamenIndividual.set(true);
    const variante = this.esModoNuevaVariante() ? this.siguienteVarianteNueva() : (this.varianteSeleccionada() || 'A');

    this._cartillasOmr.generarExamenEstudiante(item.id, estudiante.codigoEstudiante, variante).subscribe({
      next: prep => {
        this.generandoExamenIndividual.set(false);
        this.loteCartillasActual.set(prep);
        this.cerrarModalGenerarExamen();
        this._mostrarToast(
          `Examen generado con éxito para ${estudiante.nombreCompleto} (Variante Tipo ${variante}).`,
          'success'
        );
      },
      error: err => {
        this.generandoExamenIndividual.set(false);
        const msg = err?.error?.message || err?.message || 'Error al compilar el examen individual con Typst.';
        this._mostrarToast(msg, 'error');
      }
    });
  }

  public simularHabilitadoSegundaInstanciaEnMarcas(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || this.simulandoRezagado()) return;

    this.simulandoRezagado.set(true);
    this._resolverGrupoSEA(item).pipe(
      switchMap(groupId => {
        if (!groupId) {
          return throwError(() => new Error('No se encontró el grupo oficial en SEA.'));
        }
        return this._studentService.getEstudiantesPorMateriaYGrupo(item.codigo, item.grupo, groupId).pipe(
          switchMap(estudiantes => {
            const yaEnMarcas = new Set((this.loteCartillasActual()?.estudiantes || []).map(e => String(e.codigoEstudiante || '').trim()));
            const candidato = estudiantes.find(e => {
              const c = String(e.codigo || '').trim();
              return c && !yaEnMarcas.has(c) && !e.secondInstance;
            });
            if (!candidato) {
              return throwError(() => new Error('No quedan estudiantes sin habilitar por incorporar en este grupo.'));
            }
            const codigo = String(candidato.codigo || '').trim();
            return this._gateway.simularHabilitacionSegundaInstancia(groupId, codigo).pipe(
              switchMap(() => this._cartillasOmr.sincronizarNomina(item.id)),
              map(syncResp => ({ syncResp, candidato, codigo }))
            );
          })
        );
      })
    ).subscribe({
      next: ({ syncResp, candidato, codigo }) => {
        this.simulandoRezagado.set(false);
        if (syncResp?.preparacion) {
          this.loteCartillasActual.set(syncResp.preparacion);
        }
        this._mostrarToast(
          `[${codigo}] ${candidato.nombres} habilitado para 2da Instancia e incorporado. Tocá "Generar" para crear su variante.`,
          'success'
        );
      },
      error: err => {
        this.simulandoRezagado.set(false);
        const msg = err?.error?.message || err?.message || 'Error al simular habilitación de 2da Instancia.';
        this._mostrarToast(msg, 'error');
      }
    });
  }

  public simularRezagadoParaPruebas(): void {
    const item = this.evaluacionSeleccionadaCartillas();
    if (!item || this.simulandoRezagado()) return;

    this.simulandoRezagado.set(true);
    this._cartillasOmr.simularEstudianteRezagado(item.id).subscribe({
      next: prep => {
        this.simulandoRezagado.set(false);
        this.loteCartillasActual.set(prep);
        this._mostrarToast(
          'Estudiante rezagado simulado con éxito. Ahora puede generar su examen individual.',
          'info'
        );
      },
      error: err => {
        this.simulandoRezagado.set(false);
        const msg = err?.error?.message || err?.message || 'Error al simular estudiante rezagado.';
        this._mostrarToast(msg, 'error');
      }
    });
  }

  public abrirConfiguracionGeneracion(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarConfiguracion(item)) return;
    this.evaluacionSeleccionadaConfiguracion.set(item);
    this.configuracionGeneracion.set(null);
    this.cargandoConfiguracionGeneracion.set(true);
    this.dialogConfiguracionGeneracion.set(true);
    this._generacionTypst.consultarConfiguracion(item.id).subscribe({
      next: configuracion => {
        this.configuracionGeneracion.set(configuracion);
        this.cargandoConfiguracionGeneracion.set(false);
      },
      error: () => {
        this.cargandoConfiguracionGeneracion.set(false);
        this._mostrarToast('No se pudo consultar la configuración persistida de la generación.', 'error');
      }
    });
  }

  public cerrarConfiguracionGeneracion(): void {
    this.dialogConfiguracionGeneracion.set(false);
    this.evaluacionSeleccionadaConfiguracion.set(null);
    this.configuracionGeneracion.set(null);
  }

  public abrirModalHistorialGeneraciones(item: EvaluacionItemUI): void {
    this.evaluacionSeleccionadaHistorial.set(item);
    this.dialogHistorialGeneraciones.set(true);
    this.jobIdExpandido.set(null);
    this.cargarHistorialGeneraciones(item.id);
  }

  public cerrarModalHistorialGeneraciones(): void {
    if (this.restaurandoGeneracion()) return;
    this.dialogHistorialGeneraciones.set(false);
    this.evaluacionSeleccionadaHistorial.set(null);
    this.historialGeneraciones.set([]);
    this.jobIdExpandido.set(null);
  }

  public toggleExpandirEstudiantes(jobId: string): void {
    this.jobIdExpandido.update(current => current === jobId ? null : jobId);
  }

  public cargarHistorialGeneraciones(rolExamenId: string): void {
    this.cargandoHistorialGeneraciones.set(true);
    this._generacionTypst.listarHistorial(rolExamenId).subscribe({
      next: historial => {
        this.historialGeneraciones.set(historial || []);
        this.cargandoHistorialGeneraciones.set(false);
      },
      error: () => {
        this.cargandoHistorialGeneraciones.set(false);
        this._mostrarToast('No se pudo cargar el historial de generaciones.', 'error');
      }
    });
  }

  public async restaurarVersionGeneracion(job: GeneracionHistorialItem): Promise<void> {
    const item = this.evaluacionSeleccionadaHistorial();
    if (!item || this.restaurandoGeneracion()) return;

    const fechaFormateada = this.formatearFechaHoraAuditoria(job.solicitadoEn);
    const confirmado = await this._feedback.confirmar(
      `¿Está seguro de restaurar la versión generada el ${fechaFormateada} (${job.totalEstudiantes} estudiantes)?\n\n` +
      `Esta acción reasignará las variantes de examen de todos los estudiantes a dicha versión y, si ya existen cartillas escaneadas en OMR, las sincronizará y recalificará automáticamente contra el patrón correspondiente.`,
      'Restaurar Versión de Generación',
      'warning',
      'Restaurar Versión'
    );

    if (!confirmado) return;

    this.restaurandoGeneracion.set(true);
    this._generacionTypst.restaurarGeneracion(item.id, job.jobId).subscribe({
      next: res => {
        this.restaurandoGeneracion.set(false);
        this._mostrarToast(res.mensaje || 'Versión de generación restaurada con éxito.', 'success');
        this.cargarHistorialGeneraciones(item.id);
        this._cargarEvaluaciones();
      },
      error: err => {
        this.restaurandoGeneracion.set(false);
        const msg = err?.error?.message || err?.message || 'Error al restaurar la versión de generación.';
        this._mostrarToast(msg, 'error');
      }
    });
  }

  public nombreMapeo(mapeo: ConfiguracionGeneracion['mapeos'][number]): string {
    return [mapeo.nombres, mapeo.apellidoPaterno, mapeo.apellidoMaterno]
      .filter(valor => valor && valor.trim())
      .join(' ');
  }

  public isEstadoSeleccionado(etapa: string): boolean {
    return this.estadosSeleccionados().includes(etapa);
  }

  public seleccionarTodosLosEstados(): void {
    this.estadosSeleccionados.set([]);
    this.soloConRezagados.set(false);
    this.soloConAgendaReprogramada.set(false);
  }

  public toggleSoloConRezagados(): void {
    this.soloConRezagados.update(actual => !actual);
  }

  public toggleSoloConAgendaReprogramada(): void {
    this.soloConAgendaReprogramada.update(actual => !actual);
  }

  public puedeAbrirAgendaReprogramacion(item: EvaluacionItemUI): boolean {
    if (!(this.esDirectorCarrera() || this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones())) {
      return false;
    }
    if (this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA') return false;
    return ['Generado', 'Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado', 'Confirmado'].includes(item.etapa);
  }

  public abrirModalAgendarReprogramacion(item: EvaluacionItemUI): void {
    this.evaluacionParaAgendarReprogramacion.set(item);
    this.dialogAgendarReprogramacion.set(true);
  }

  public cerrarModalAgendarReprogramacion(): void {
    this.dialogAgendarReprogramacion.set(false);
    this.evaluacionParaAgendarReprogramacion.set(null);
  }

  public alCambiarAgendaReprogramacion(): void {
    this._mostrarToast('Agenda de examen reprogramado actualizada.');
    this._cargarEvaluaciones();
  }

  public aplicarSeleccionAgendadosRezagados(
    itemArg?: EvaluacionItemUI | null,
    prepArg?: PreparacionCartillasOmr | null
  ): void {
    const item = itemArg ?? this.evaluacionSeleccionadaCartillas();
    const preparacion = prepArg ?? this.loteCartillasActual();
    if (!item || !preparacion || !this.mostrarSeleccionRezagados()) return;
    const codigosDisponibles = new Set((preparacion.estudiantes || []).map(e => e.codigoEstudiante));
    const preseleccion = new Set<string>();
    for (const ag of (item.reprogramacionesAgendadas || [])) {
      if (ag?.estado !== 'PROGRAMADO') continue;
      for (const est of (ag.estudiantes || [])) {
        if (est?.codigoEstudiante && est.estadoIndividual === 'PROGRAMADO' && codigosDisponibles.has(est.codigoEstudiante)) {
          preseleccion.add(est.codigoEstudiante);
        }
      }
    }
    if (preseleccion.size > 0) {
      this.estudiantesSeleccionadosRezagados.set(preseleccion);
    }
  }

  private _resolverPreguntasPorDefectoParcial(item: EvaluacionItemUI): number {
    const clave = this.resolverClaveParcial(item.tipo);
    const est = this._configuracionEvaluaciones.configuracion()?.estructuraPreguntas?.[clave];
    if (est?.totalPreguntas && est.totalPreguntas > 0) {
      return est.totalPreguntas;
    }
    return clave === 'FINAL' ? 60 : 30;
  }

  public abrirModalDetalleRezagados(item: EvaluacionItemUI): void {
    this.evaluacionSeleccionadaRezagados.set(item);
    this.estudiantesRezagadosDetalle.set([]);
    this.cargandoDetalleRezagados.set(true);
    this.dialogDetalleRezagados.set(true);
    this._rolService.obtenerRezagados(item.id).subscribe({
      next: lista => {
        this.estudiantesRezagadosDetalle.set(lista || []);
        this.cargandoDetalleRezagados.set(false);
      },
      error: () => {
        this.cargandoDetalleRezagados.set(false);
        this._mostrarToast('No se pudo consultar el detalle de estudiantes reprogramados.', 'error');
      }
    });
  }

  public cerrarModalDetalleRezagados(): void {
    this.dialogDetalleRezagados.set(false);
    this.evaluacionSeleccionadaRezagados.set(null);
    this.estudiantesRezagadosDetalle.set([]);
  }

  public toggleEstadoFiltro(etapa: string): void {
    const actual = this.estadosSeleccionados();
    if (actual.includes(etapa)) {
      this.estadosSeleccionados.set(actual.filter(e => e !== etapa));
    } else {
      this.estadosSeleccionados.set([...actual, etapa]);
    }
  }

  public getPasosFlujo(item: EvaluacionItemUI): StepDef[] {
    if (item.modalidad === 'VIRTUAL') {
      const pasosVirtual: StepDef[] = [
        { key: 'Programado', label: 'Programado', icon: 'pi pi-calendar' },
        { key: 'Validado', label: 'Validado', icon: 'pi pi-shield' }
      ];
      if (item.requiereVerificacion) {
        pasosVirtual.push({ key: 'Verificado', label: 'Verificado', icon: 'pi pi-verified' });
      }
      pasosVirtual.push({ key: 'Generado', label: 'Sala Virtual', icon: 'pi pi-desktop' });
      pasosVirtual.push({ key: 'Calificado', label: 'Calificado', icon: 'pi pi-check-circle' });
      return pasosVirtual;
    }
    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA') {
      return [
        { key: 'Programado', label: 'Programado', icon: 'pi pi-calendar' },
        { key: 'Validado', label: 'Validado', icon: 'pi pi-shield' },
        { key: 'Impreso', label: 'Impreso', icon: 'pi pi-print' },
        { key: 'Entregado', label: 'Entregado', icon: 'pi pi-send' },
        { key: 'Devuelto', label: 'Devuelto', icon: 'pi pi-replay' },
        { key: 'Pendiente de notas', label: 'Pendiente de notas', icon: 'pi pi-upload' },
        { key: 'Calificado', label: 'Calificado', icon: 'pi pi-check-circle' },
        { key: 'Confirmado', label: 'Confirmado', icon: 'pi pi-check-square' }
      ];
    }
    if (item.requiereVerificacion) {
      return [
        { key: 'Programado', label: 'Programado', icon: 'pi pi-calendar' },
        { key: 'Validado', label: 'Validado', icon: 'pi pi-shield' },
        { key: 'Verificado', label: 'Verificado', icon: 'pi pi-verified' },
        { key: 'Generado', label: 'Generado', icon: 'pi pi-bolt' },
        { key: 'Impreso', label: 'Impreso', icon: 'pi pi-print' },
        { key: 'Entregado', label: 'Entregado', icon: 'pi pi-send' },
        { key: 'Devuelto', label: 'Devuelto', icon: 'pi pi-replay' },
        { key: 'Pendiente de notas', label: 'Pendiente de calificación', icon: 'pi pi-upload' },
        { key: 'Calificado', label: 'Calificado', icon: 'pi pi-check-circle' }
      ];
    }
    return this.flujoOficial.map(step => step.key === 'Pendiente de notas'
      && item.modalidad === 'PRESENCIAL_CARTILLA'
      ? { ...step, label: 'Pendiente de calificación' }
      : step);
  }

  public getPasoBotonClass(item: EvaluacionItemUI, pasoKey: EtapaEvaluacion): string {
    const pasos = this.getPasosFlujo(item).map(p => p.key);
    const currentIdx = pasos.indexOf(item.etapa);
    const pasoIdx = pasos.indexOf(pasoKey);

    if (this.validacionPorBancoBloqueada(item, pasoKey)) {
      return 'bg-muted/40 text-muted-foreground/50 border border-dashed border-amber-300 cursor-not-allowed';
    }

    if (this.politicaTemporalBloqueada(item, pasoKey)) {
      return 'bg-muted/40 text-muted-foreground/50 border border-dashed border-orange-300 cursor-not-allowed';
    }

    if (this.pasoBloqueadoPorCartillas(item, pasoKey)) {
      return 'bg-amber-50 text-amber-700 border border-amber-300 border-dashed cursor-not-allowed';
    }

    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA'
        && ['Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas'].includes(item.etapa)
        && pasoKey === 'Calificado') {
      return 'bg-amber-50 text-amber-700 border border-amber-300 font-bold hover:bg-amber-100';
    }

    // Manejo específico del paso Verificado
    if (pasoKey === 'Verificado') {
      if (item.etapa === 'Programado') {
        return 'bg-muted/40 text-muted-foreground/40 border border-transparent cursor-not-allowed';
      }
      if (item.estadoVerificacion === 'VERIFICADO' || (currentIdx > pasos.indexOf('Verificado') && currentIdx !== -1)) {
        return 'bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold hover:bg-emerald-100';
      }
      if (item.estadoVerificacion === 'DEVUELTO') {
        return 'bg-rose-50 text-rose-700 border border-rose-300 font-bold hover:bg-rose-100 animate-pulse';
      }
      return 'bg-amber-50 text-amber-700 border border-amber-300 font-bold hover:bg-amber-100';
    }

    const puedeAutoHeredar = this._puedeGenerarDirectoConAutoHerencia(item);

    // Bloqueo preventivo de Generado si requiere verificación y no está verificado (salvo auto-herencia del Final ya verificado)
    if (pasoKey === 'Generado'
        && item.requiereVerificacion
        && item.estadoVerificacion !== 'VERIFICADO'
        && !puedeAutoHeredar) {
      return 'bg-muted/40 text-muted-foreground/50 border border-dashed border-amber-300 cursor-not-allowed';
    }

    // Si ya está verificado y está en etapa Validado (o listo para auto-heredar del Final), Generado está habilitado
    if (pasoKey === 'Generado'
        && ((item.requiereVerificacion && item.estadoVerificacion === 'VERIFICADO' && item.etapa === 'Validado')
          || puedeAutoHeredar)) {
      return 'bg-card text-purple-700 border border-purple-300 hover:bg-purple-100 font-bold animate-pulse hover:animate-none';
    }

    // Progreso estándar
    if (pasoIdx < currentIdx) {
      return 'bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold hover:bg-emerald-100';
    } else if (pasoIdx === currentIdx) {
      return 'bg-purple-700 text-white font-black shadow-xs ring-2 ring-purple-300 scale-105';
    } else if (pasoIdx === currentIdx + 1 && (!item.requiereVerificacion || item.estadoVerificacion === 'VERIFICADO')) {
      return 'bg-card text-purple-700 border border-purple-300 hover:bg-purple-100 font-bold animate-pulse hover:animate-none';
    } else {
      return 'bg-muted/40 text-muted-foreground/40 border border-transparent cursor-not-allowed';
    }
  }

  public getPasoIcon(item: EvaluacionItemUI, st: StepDef): string {
    const pasos = this.getPasosFlujo(item).map(p => p.key);
    const currentIdx = pasos.indexOf(item.etapa);
    const pasoIdx = pasos.indexOf(st.key);

    if (st.key === 'Verificado') {
      if (item.estadoVerificacion === 'VERIFICADO' || (currentIdx > pasos.indexOf('Verificado') && currentIdx !== -1)) {
        return 'pi pi-check';
      }
      if (item.estadoVerificacion === 'DEVUELTO') {
        return 'pi pi-exclamation-triangle';
      }
      if (item.etapa === 'Validado') {
        return 'pi pi-clock';
      }
      return 'pi pi-verified';
    }

    if (pasoIdx < currentIdx) {
      return 'pi pi-check';
    }
    return st.icon;
  }

  public getPasoTooltip(item: EvaluacionItemUI, st: StepDef): string {
    const pasos = this.getPasosFlujo(item).map(p => p.key);
    const currentIdx = pasos.indexOf(item.etapa);
    const pasoIdx = pasos.indexOf(st.key);
    const actividad = this.auditoriaDeEtapa(item, st.key);

    if (st.key === 'Verificado') {
      if (item.estadoVerificacion === 'VERIFICADO' || (currentIdx > pasos.indexOf('Verificado') && currentIdx !== -1)) {
        const por = item.verificadoPor ? ` por ${item.verificadoPor}` : '';
        return `Examen verificado y aprobado${por}. Listo para generar`;
      }
      if (item.estadoVerificacion === 'DEVUELTO') {
        const veces = item.cantidadDevoluciones ? ` (${item.cantidadDevoluciones} ${item.cantidadDevoluciones === 1 ? 'vez observado' : 'veces observado'})` : '';
        return `Devuelto con observaciones: El verificador devolvió el banco con observaciones al docente titular${veces}.`;
      }
      if (item.etapa === 'Validado') {
        return 'Pendiente de verificación: En espera de revisión por el verificador designado.';
      }
      return 'Verificación académica requerida antes de generar.';
    }

    const puedeAutoHeredar = this._puedeGenerarDirectoConAutoHerencia(item);

    if (st.key === 'Generado'
        && item.requiereVerificacion
        && item.estadoVerificacion !== 'VERIFICADO'
        && !puedeAutoHeredar) {
      if (item.estadoVerificacion === 'DEVUELTO') {
        const veces = item.cantidadDevoluciones ? ` (${item.cantidadDevoluciones} ${item.cantidadDevoluciones === 1 ? 'vez devuelto' : 'veces devuelto'})` : '';
        return `Bloqueado: El examen presenta observaciones y fue devuelto al docente titular${veces}.`;
      }
      return 'Bloqueado: El examen debe ser verificado antes de generar el documento oficial.';
    }

    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA' && st.key === 'Calificado'
        && ['Impreso', 'Entregado', 'Devuelto', 'Pendiente de notas'].includes(item.etapa)) {
      return 'Clic para registrar notas del docente y calificar';
    }

    if (pasoIdx <= currentIdx && actividad) {
      return `Completado: ${this.formatearFechaHoraAuditoria(actividad.fechaEvento)} · ${actividad.usuario || 'Sistema'}`;
    }
    if (pasoIdx < currentIdx) return `Completado: ${st.label}`;
    if (pasoIdx === currentIdx) {
      if (this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA'
          && st.key === 'Generado'
          && (item.etapa === 'Generado' || item.etapa === 'Impreso')
          && item.modalidad !== 'VIRTUAL'
          && item.modalidad !== 'PRESENCIAL_SIN_CARTILLA') {
        return 'Clic para sumar estudiantes o generar nuevas variantes';
      }
      if (item.modalidad === 'VIRTUAL' && st.key === 'Generado') {
        return 'Gestionar sala virtual y monitorear examen';
      }
      if (item.modalidad === 'VIRTUAL' && st.key === 'Calificado') {
        return 'Examen virtual concluido y calificado. Clic para ver notas';
      }
      return `Estado actual: ${st.label}`;
    }
    if (pasoIdx === currentIdx + 1
        || (item.requiereVerificacion && item.estadoVerificacion === 'VERIFICADO' && st.key === 'Generado')
        || (st.key === 'Generado' && puedeAutoHeredar)) {
      if (this.validacionPorBancoBloqueada(item, st.key)) {
        return 'Este estado se asigna automáticamente cuando el docente carga y se valida el banco de preguntas';
      }
      if (this.politicaTemporalBloqueada(item, st.key)) {
        return this.mensajePoliticaTemporal(item, st.key);
      }
      if (this.pasoBloqueadoPorCartillas(item, st.key)) {
        return 'Confirma primero la impresión de las marcas OMR y de la lista de estudiantes';
      }
      if (st.key === 'Generado' && puedeAutoHeredar) {
        return 'Clic para heredar el banco del Examen Final y generar el examen';
      }
      if (st.key === 'Validado') return 'Clic para Validar y Encriptar Examen de Docente';
      if (this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA'
          && st.key === 'Generado'
          && (item.etapa === 'Generado' || item.etapa === 'Impreso')
          && item.modalidad !== 'VIRTUAL'
          && item.modalidad !== 'PRESENCIAL_SIN_CARTILLA') {
        return 'Clic para sumar estudiantes o generar nuevas variantes';
      }
      if (item.modalidad === 'VIRTUAL' && st.key === 'Generado') {
        return (item.variantesGeneradas && item.variantesGeneradas > 0)
          ? 'Gestionar sala virtual y proyectar tokens'
          : 'Clic para preparar examen y generar sala virtual';
      }
      if (item.modalidad === 'VIRTUAL' && st.key === 'Calificado') {
        return 'Concluir examen y registrar calificaciones automáticas';
      }
      if (st.key === 'Generado') return 'Clic para generar el examen PDF';
      if (st.key === 'Pendiente de notas') return 'Habilita la carga de notas del docente o el procesamiento OMR';
      return `Clic para avanzar a: ${st.label}`;
    }
    if (item.modalidad === 'VIRTUAL' && st.key === 'Calificado') {
      return 'Se califica automáticamente al concluir el examen en la sala virtual';
    }
    return `Pendiente: ${st.label}`;
  }

  public clickPasoEstado(item: EvaluacionItemUI, pasoKey: EtapaEvaluacion): void {
    if (this.esConsultaAcademica()) {
      this._mostrarToast(this.esVicerrector()
        ? 'El vicerrector cuenta con acceso de consulta para sus sedes académicas.'
        : 'El director de carrera cuenta con acceso de consulta para su alcance académico.', 'warning');
      return;
    }

    const pasos = this.getPasosFlujo(item).map(p => p.key);
    const currentIdx = pasos.indexOf(item.etapa);
    const pasoIdx = pasos.indexOf(pasoKey);

    if (this.validacionPorBancoBloqueada(item, pasoKey)) {
      this._mostrarToast('El estado Validado se asigna automáticamente cuando el docente carga y se valida el banco de preguntas.', 'warning');
      return;
    }

    if (this.pasoBloqueadoPorCartillas(item, pasoKey)) {
      if (this.estadoMarcas()[item.id] === undefined) {
        this._cartillasOmr.obtenerPreparacion(item.id).subscribe({
          next: preparacion => {
            this.estadoMarcas.update(e => ({ ...e, [item.id]: preparacion.estadoImpresion }));
            this.estadoListas.update(e => ({ ...e, [item.id]: preparacion.estadoImpresionLista }));
            if (preparacion.estadoImpresion === 'IMPRESO' && preparacion.estadoImpresionLista === 'IMPRESO') {
              this.procesarTransicionAEntregado(item);
            } else {
              this._mostrarToast('Antes de pasar a Entregado, confirma la impresión de las marcas OMR y de la lista de estudiantes.', 'warning');
            }
          },
          error: () => {
            this._mostrarToast('Antes de pasar a Entregado, confirma la impresión de las marcas OMR y de la lista de estudiantes.', 'warning');
          }
        });
        return;
      }
      this._mostrarToast('Antes de pasar a Entregado, confirma la impresión de las marcas OMR y de la lista de estudiantes.', 'warning');
      return;
    }

    if (this.politicaTemporalBloqueada(item, pasoKey)) {
      this._mostrarToast(this.mensajePoliticaTemporal(item, pasoKey), 'warning');
      return;
    }

    if (pasoKey === 'Verificado') {
      if (item.estadoVerificacion === 'VERIFICADO') {
        this._mostrarToast(`Examen verificado y aprobado${item.verificadoPor ? ' por ' + item.verificadoPor : ''}. Listo para generar.`, 'success');
      } else if (item.estadoVerificacion === 'DEVUELTO') {
        const veces = item.cantidadDevoluciones ? ` (${item.cantidadDevoluciones} ${item.cantidadDevoluciones === 1 ? 'vez observado' : 'veces observado'})` : '';
        this._mostrarToast(`El banco de preguntas presenta observaciones del verificador y fue devuelto al docente titular${veces}.`, 'error');
      } else {
        this._mostrarToast('El examen se encuentra en espera de dictamen por el docente verificador.', 'info');
      }
      return;
    }

    if (pasoKey === 'Generado'
        && item.requiereVerificacion
        && item.estadoVerificacion !== 'VERIFICADO'
        && !this._puedeGenerarDirectoConAutoHerencia(item)) {
      this._mostrarToast(item.estadoVerificacion === 'DEVUELTO'
        ? 'El examen presenta observaciones y fue devuelto al docente titular. Debe subsanarse antes de generar.'
        : 'El examen debe ser verificado antes de generar el documento oficial.', 'warning');
      return;
    }

    if (pasoKey === 'Impreso'
        && item.modalidad === 'PRESENCIAL_SIN_CARTILLA'
        && item.etapa === 'Validado') {
      this.abrirConfirmacionImpresionSinCartilla(item);
      return;
    }

    if (item.modalidad === 'VIRTUAL' && pasoKey === 'Generado') {
      this.abrirSalaVirtualDesdeLista(item);
      return;
    }

    if (item.modalidad === 'VIRTUAL' && pasoKey === 'Calificado') {
      if (item.etapa === 'Calificado') {
        this.abrirResultadosVirtuales(item);
        return;
      }
      this.abrirSalaVirtualDesdeLista(item);
      return;
    }

    const esSegundaInstancia = this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA';
    if (pasoKey === 'Generado' && (
      item.etapa === 'Validado'
      || item.etapa === 'Programado'
      || (esSegundaInstancia && (item.etapa === 'Generado' || item.etapa === 'Impreso'))
    )) {
      this.abrirModalParametrizacion(item);
      return;
    }

    if (pasoKey === 'Calificado' && item.modalidad === 'PRESENCIAL_CARTILLA') {
      if (item.etapa === 'Calificado' || item.etapa === 'Confirmado') {
        this.abrirNotasOmr(item);
        return;
      }
      if (item.etapa === 'Pendiente de notas' || item.etapa === 'Devuelto') {
        this.abrirCalificacionOmr(item);
        return;
      }
    }

    if (pasoKey === 'Calificado' && item.modalidad === 'PRESENCIAL_SIN_CARTILLA') {
      if (item.etapa === 'Calificado' || item.etapa === 'Confirmado' || this.puedeEditarNotasDocente(item)) {
        this.abrirNotasDocente(item);
        return;
      }
    }

    if (pasoIdx === currentIdx + 1) {
      if (pasoKey === 'Entregado') {
        this.procesarTransicionAEntregado(item);
        return;
      }
      if (pasoKey === 'Devuelto') {
        this.procesarTransicionADevuelto(item);
        return;
      }

      const nuevoEstado = this.estadoBackendParaEtapa(pasoKey);
      this._rolService.transicionarEstado(item.id, {
        nuevoEstado
      }).subscribe({
        next: rolActualizado => {
          const actualizado = this._mapearRolResponseA_UI(rolActualizado);
          this.evaluaciones.update(items => items.map(actual => actual.id === item.id ? actualizado : actual));
          this._mostrarToast(`${item.codigo}: Estado avanzado a '${this.etiquetaPaso(actualizado, actualizado.etapa)}'.`);
        },
        error: err => this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo actualizar el estado oficial del examen.', 'error')
      });
    }
  }

  public abrirPatronCalificado(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarPatronCalificado(item)) return;
    this.evaluacionSeleccionadaPatron.set(item);
    this.patronCalificado.set(null);
    this.errorPatronCalificado.set(null);
    this.cargandoPatronCalificado.set(true);
    this.dialogPatronCalificado.set(true);
    this._omrService.consultarPatronCalificado(item.id).subscribe({
      next: patron => {
        if (this.evaluacionSeleccionadaPatron()?.id !== item.id) return;
        this.patronCalificado.set(patron);
        this.cargandoPatronCalificado.set(false);
      },
      error: err => {
        this.cargandoPatronCalificado.set(false);
        this.errorPatronCalificado.set(err?.error?.message || 'No se pudo consultar el patrón oficial. Verifique que la evaluación ya fue devuelta y que su usuario tenga alcance al campus.');
      }
    });
  }

  public cerrarPatronCalificado(): void {
    this.dialogPatronCalificado.set(false);
    this.evaluacionSeleccionadaPatron.set(null);
    this.patronCalificado.set(null);
    this.errorPatronCalificado.set(null);
    this.cargandoPatronCalificado.set(false);
  }

  public preguntasDeVariante(variante: any): number[] {
    const total = variante?.totalPreguntas || (variante?.respuestas ? Object.keys(variante.respuestas).length : 30);
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  public esPreguntaAnuladaEnVariante(variante: any, pregunta: number): boolean {
    if (!variante || !pregunta) return false;
    return (variante.preguntasAnuladas || []).includes(pregunta);
  }

  public imprimirPatronCalificadoDirecto(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarPatronCalificado(item) || this.imprimiendoPatronCalificado()) return;

    this.imprimiendoPatronCalificado.set(true);
    const ventana = window.open('', '_blank');
    this._omrService.imprimirPatronCalificado(item.id).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        if (ventana) {
          ventana.location.href = url;
        } else {
          window.open(url, '_blank');
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.imprimiendoPatronCalificado.set(false);
        this._mostrarToast('Patrón oficial generado. Puedes imprimirlo desde la ventana del PDF.');
      },
      error: async err => {
        ventana?.close();
        this.imprimiendoPatronCalificado.set(false);
        let mensaje = 'No se pudo generar la planilla de patrones. Verifica que el examen haya sido devuelto.';
        if (err?.error instanceof Blob) {
          try {
            const raw = await err.error.text();
            const parsed = JSON.parse(raw);
            mensaje = parsed.message || parsed.error || mensaje;
          } catch {
            mensaje = err.message || mensaje;
          }
        } else {
          mensaje = err?.error?.message || err?.error?.error || err?.message || mensaje;
        }
        this._mostrarToast(mensaje, 'error');
      }
    });
  }

  public campusKey(campus: CampusDisponible): string {
    return campus.campusId || campus.code || `${campus.branchOfficeCode}-${campus.name}`;
  }

  public etiquetaCarreraSeleccionada(): string {
    return this.todasCarrerasSeleccionadas()
      ? (this.esEvaluacionesPorCampus() ? (this.todosCampusesSeleccionados() ? 'Todas las carreras (todos los campus)' : 'Todas las carreras del campus') : 'Todas las carreras de la sede')
      : (this.carreraSeleccionada()?.careerName || '—');
  }

  public onCampusChange(key: string): void {
    if (key === this.campusTodosCodigo) {
      this.todosCampusesSeleccionados.set(true);
      this.campusSeleccionado.set(null);
      const branchCode = this.campuses()[0]?.branchOfficeCode;
      if (branchCode) {
        this.sedeSeleccionada.set(
          this.sedes().find(sede => sede.code === branchCode) || null
        );
        this._cargarCarreras(branchCode);
      }
      return;
    }

    this.todosCampusesSeleccionados.set(false);
    const campus = this.campuses().find(item => this.campusKey(item) === key);
    if (!campus) return;

    this.campusSeleccionado.set(campus);
    this.sedeSeleccionada.set(
      this.sedes().find(sede => sede.code === campus.branchOfficeCode) || null
    );
    this._cargarCarreras(campus.branchOfficeCode);
  }

  public abrirConfirmacionImpresionSinCartilla(item: EvaluacionItemUI): void {
    if (item.modalidad !== 'PRESENCIAL_SIN_CARTILLA' || item.etapa !== 'Validado') return;

    this.evaluacionSeleccionadaImpresionSinCartilla.set(item);
    this.documentoSinCartilla.set(null);
    this.errorDocumentoSinCartilla.set(null);
    this.archivoSinCartillaDescargado.set(false);
    this.cargandoDocumentoSinCartilla.set(true);
    this.dialogImpresionSinCartilla.set(true);

    this._sinCartillaService.obtenerDocumento(item.id).subscribe({
      next: documento => {
        this.documentoSinCartilla.set(documento);
        this.cargandoDocumentoSinCartilla.set(false);
      },
      error: err => {
        this.cargandoDocumentoSinCartilla.set(false);
        this.errorDocumentoSinCartilla.set(
          err?.error?.error || err?.error?.message || 'No se pudo consultar el archivo oficial del examen.'
        );
      }
    });
  }

  public cancelarImpresionSinCartilla(): void {
    if (this.confirmandoImpresionSinCartilla()) return;
    this.dialogImpresionSinCartilla.set(false);
    this.evaluacionSeleccionadaImpresionSinCartilla.set(null);
    this.documentoSinCartilla.set(null);
    this.errorDocumentoSinCartilla.set(null);
    this.archivoSinCartillaDescargado.set(false);
  }

  public descargarDocumentoSinCartilla(): void {
    const item = this.evaluacionSeleccionadaImpresionSinCartilla();
    const documento = this.documentoSinCartilla();
    if (!item || !documento || this.descargandoDocumentoSinCartilla()) return;

    this.descargandoDocumentoSinCartilla.set(true);
    this._sinCartillaService.descargarDocumento(item.id).subscribe({
      next: archivo => {
        const url = window.URL.createObjectURL(archivo);
        const enlace = window.document.createElement('a');
        enlace.href = url;
        enlace.download = documento.nombreArchivo || `${item.codigo}_examen_sin_cartilla.docx`;
        enlace.click();
        enlace.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(url), 1500);
        this.descargandoDocumentoSinCartilla.set(false);
        this.archivoSinCartillaDescargado.set(true);
      },
      error: async err => {
        this.descargandoDocumentoSinCartilla.set(false);
        let mensaje = 'No se pudo descargar el archivo del examen.';
        if (err?.error instanceof Blob) {
          try {
            const raw = await err.error.text();
            const parsed = JSON.parse(raw);
            mensaje = parsed.error || parsed.message || mensaje;
          } catch {
            mensaje = err.message || mensaje;
          }
        } else {
          mensaje = err?.error?.error || err?.error?.message || err?.message || mensaje;
        }
        this._mostrarToast(mensaje, 'error');
      }
    });
  }

  public confirmarImpresionSinCartilla(): void {
    const item = this.evaluacionSeleccionadaImpresionSinCartilla();
    if (!item || !this.documentoSinCartilla() || this.confirmandoImpresionSinCartilla()) return;

    this.confirmandoImpresionSinCartilla.set(true);
    this._rolService.transicionarEstado(item.id, {
      nuevoEstado: 'IMPRESO'
    }).subscribe({
      next: rolActualizado => {
        const actualizado = this._mapearRolResponseA_UI(rolActualizado);
        this.evaluaciones.update(items => items.map(actual => actual.id === item.id ? actualizado : actual));
        this.confirmandoImpresionSinCartilla.set(false);
        this.cancelarImpresionSinCartilla();
        this._mostrarToast(`${item.codigo}: impresión confirmada y examen pasado a Impreso.`);
      },
      error: err => {
        this.confirmandoImpresionSinCartilla.set(false);
        this._mostrarToast(err?.error?.error || err?.error?.message || 'No se pudo pasar el examen a Impreso.', 'error');
      }
    });
  }

  public formatoTamanoArchivo(bytes: number): string {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private estadoBackendParaEtapa(etapa: EtapaEvaluacion): RolExamenResponse['estadoFlujo'] {
    const estados: Record<EtapaEvaluacion, RolExamenResponse['estadoFlujo']> = {
      'Programado': 'PROGRAMADO',
      'Validado': 'VALIDADO',
      'Verificado': 'VALIDADO',
      'Generado': 'GENERADO',
      'Impreso': 'IMPRESO',
      'Entregado': 'ENTREGADO',
      'Devuelto': 'DEVUELTO',
      'Pendiente de notas': 'PENDIENTE_NOTAS',
      'Calificado': 'CALIFICADO',
      'Confirmado': 'CONFIRMADO'
    };
    return estados[etapa];
  }

  private etiquetaPaso(item: EvaluacionItemUI, etapa: EtapaEvaluacion): string {
    if (item.modalidad === 'VIRTUAL' && etapa === 'Generado') {
      return 'Sala Virtual';
    }
    return item.modalidad === 'PRESENCIAL_CARTILLA' && etapa === 'Pendiente de notas'
      ? 'Pendiente de calificación'
      : etapa;
  }

  public abrirCalificacionOmr(item: EvaluacionItemUI): void {
    if (item.etapa !== 'Devuelto' && item.etapa !== 'Pendiente de notas' && item.etapa !== 'Calificado' && item.etapa !== 'Confirmado') return;
    this.evaluacionSeleccionadaOmr.set(item);
    this.archivoOmrSeleccionado.set(null);
    this.impresoraCalificacionOmr.set('');
    this.permitirCantidadDiferenteOmr.set(false);
    this.reemplazarCalificacionesPreviasOmr.set(false);
    this.resultadoCalificacionOmr.set(null);
    this.edicionesOmr.set({});
    this.edicionesRespuestasOmr.set({});
    this.previewPaginasOmr.set([]);
    this.paginaPreviewOmr.set(null);
    this.cargandoPreviewOmr.set(false);
    this.recalibrandoOmr.set({});
    this.anulacionesOmr.set([]);
    this.patronGestionOmr.set(null);
    this.errorPatronGestion.set(null);
    this.cerrarDialogoAnulacionOmr();
    this.cerrarGestionPatronesAnulaciones();
    this.procesandoCalificacionOmr.set(false);
    this.guardandoCalificacionOmr.set(false);
    this._detenerProgresoCalificacionOmr();
    this.porcentajeProgresoOmr.set(0);
    this.tiempoTranscurridoOmr.set(0);
    this.pasoActualProgresoOmr.set('Listo para procesar');
    this.mensajeCalificacionOmr.set('Seleccione el PDF escaneado para iniciar la lectura página por página.');
    this.errorCalificacionOmr.set(false);
    this.dialogCalificacionOmr.set(true);

    this.cargarPatronGestion(item.id);
    this._omrService.listarAnulaciones(item.id).subscribe({
      next: anulaciones => {
        const list = anulaciones || [];
        this.anulacionesOmr.set(list);
        this.recalcularLecturasConAnulaciones(list);
      },
      error: () => this._mostrarToast('No se pudieron consultar las excepciones de preguntas de esta evaluación.', 'error')
    });
  }

  public cerrarCalificacionOmr(): void {
    if (this.procesandoCalificacionOmr() || this.guardandoCalificacionOmr()) return;
    this._detenerProgresoCalificacionOmr();
    this.dialogCalificacionOmr.set(false);
    this.cerrarGestionPatronesAnulaciones();
    this.evaluacionSeleccionadaOmr.set(null);
    this.archivoOmrSeleccionado.set(null);
    this.impresoraCalificacionOmr.set('');
    this.permitirCantidadDiferenteOmr.set(false);
    this.reemplazarCalificacionesPreviasOmr.set(false);
    this.resultadoCalificacionOmr.set(null);
    this.edicionesOmr.set({});
    this.edicionesRespuestasOmr.set({});
    this.previewPaginasOmr.set([]);
    this.paginaPreviewOmr.set(null);
    this.paginasPreviewOcultas.set({});
    this.tabRespuestasOmr.set({});
    this.cargandoPreviewOmr.set(false);
    this.recalibrandoOmr.set({});
    this.anulacionesOmr.set([]);
    this.patronGestionOmr.set(null);
    this.errorPatronGestion.set(null);
    this.cerrarDialogoAnulacionOmr();
  }

  public async seleccionarArchivoOmr(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0] || null;
    this.archivoOmrSeleccionado.set(archivo);
    this.resultadoCalificacionOmr.set(null);
    this.edicionesRespuestasOmr.set({});
    this.previewPaginasOmr.set([]);
    this.paginaPreviewOmr.set(null);
    this.paginasPreviewOcultas.set({});
    this.tabRespuestasOmr.set({});
    this.errorCalificacionOmr.set(false);
    this.mensajeCalificacionOmr.set(archivo ? 'Archivo listo para procesar.' : 'Seleccione el PDF escaneado para iniciar la lectura.');

    if (archivo) {
      this.cargandoPreviewOmr.set(true);
      try {
        const paginas = await this._renderizarPreviewEscaneado(archivo);
        this.previewPaginasOmr.set(paginas);
      } catch (error) {
        console.error('Error renderizando previsualización del escaneado OMR:', error);
        this.mensajeCalificacionOmr.set('El escaneado quedó listo, pero no se pudo preparar su previsualización.');
      } finally {
        this.cargandoPreviewOmr.set(false);
      }
    }
  }

  private async _renderizarPreviewEscaneado(archivo: File): Promise<string[]> {
    const esPdf = archivo.type === 'application/pdf' || archivo.name.toLowerCase().endsWith('.pdf');
    if (!esPdf) {
      return new Promise<string[]>((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => typeof lector.result === 'string' ? resolve([lector.result]) : reject(new Error('Imagen sin contenido.'));
        lector.onerror = () => reject(lector.error || new Error('No se pudo leer la imagen.'));
        lector.readAsDataURL(archivo);
      });
    }

    const buffer = await archivo.arrayBuffer();
    const documento = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    const paginas: string[] = [];
    for (let numeroPagina = 1; numeroPagina <= documento.numPages; numeroPagina++) {
      const pagina = await documento.getPage(numeroPagina);
      const viewportBase = pagina.getViewport({ scale: 1 });
      const escala = Math.min(1.35, 950 / viewportBase.width);
      const viewport = pagina.getViewport({ scale: escala });
      const canvas = document.createElement('canvas');
      const contexto = canvas.getContext('2d');
      if (!contexto) continue;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await pagina.render({ canvasContext: contexto, viewport }).promise;
      paginas.push(canvas.toDataURL('image/jpeg', 0.86));
      pagina.cleanup();
      canvas.width = 1;
      canvas.height = 1;
    }
    return paginas;
  }

  public alternarPreviewPagina(pagina: number): void {
    this.paginasPreviewOcultas.update(actual => ({
      ...actual,
      [pagina]: !actual[pagina]
    }));
  }

  public esPreviewVisible(pagina: number): boolean {
    return !this.paginasPreviewOcultas()[pagina];
  }

  public alternarPreviewPaginaOmr(pagina: number): void {
    this.alternarPreviewPagina(pagina);
  }

  public previewPaginaOmr(pagina: number): string | null {
    return this.previewPaginasOmr()[pagina - 1] || null;
  }

  public formatearTiempoOmr(segundos: number): string {
    const min = Math.floor(segundos / 60);
    const seg = segundos % 60;
    return `${min}:${seg < 10 ? '0' : ''}${seg}`;
  }

  public pasoProgresoOmrActivo(paso: number): boolean {
    const p = this.porcentajeProgresoOmr();
    if (paso === 1) return p >= 5 && p < 25;
    if (paso === 2) return p >= 25 && p < 55;
    if (paso === 3) return p >= 55 && p < 85;
    if (paso === 4) return p >= 85 && p < 100;
    return false;
  }

  public pasoProgresoOmrCompletado(paso: number): boolean {
    const p = this.porcentajeProgresoOmr();
    if (paso === 1) return p >= 25;
    if (paso === 2) return p >= 55;
    if (paso === 3) return p >= 85;
    if (paso === 4) return p >= 100;
    return false;
  }

  private _iniciarProgresoCalificacionOmr(): void {
    this._detenerProgresoCalificacionOmr();
    this.porcentajeProgresoOmr.set(6);
    this.pasoActualProgresoOmr.set('Iniciando lote y enviando al motor OMR...');
    this.tiempoTranscurridoOmr.set(0);
    this._inicioTiempoProgresoOmr = Date.now();

    const item = this.evaluacionSeleccionadaOmr();
    const paginasEstimadas = Math.max(1, this.previewPaginasOmr().length || item?.estudiantesInscritosCount || item?.mapeoEstudiantes?.length || 10);
    const tiempoEstimadoTotalMs = Math.max(7000, paginasEstimadas * 1200);

    this._intervaloProgresoOmr = window.setInterval(() => {
      const msTranscurridos = Date.now() - this._inicioTiempoProgresoOmr;
      const segTranscurridos = Math.floor(msTranscurridos / 1000);
      this.tiempoTranscurridoOmr.set(segTranscurridos);

      const factor = msTranscurridos / tiempoEstimadoTotalMs;
      let pct = Math.round(96 * (1 - Math.exp(-2.2 * factor)));
      if (pct < 6) pct = 6;
      if (pct > 96) pct = 96;

      this.porcentajeProgresoOmr.set(pct);

      if (pct < 25) {
        this.pasoActualProgresoOmr.set('Subiendo escaneado y preparando páginas para análisis...');
      } else if (pct < 55) {
        this.pasoActualProgresoOmr.set('Identificando códigos QR, variantes y encabezados de estudiantes...');
      } else if (pct < 85) {
        this.pasoActualProgresoOmr.set('Escaneando alvéolos OMR y extrayendo marcajes de respuestas...');
      } else if (pct < 95) {
        this.pasoActualProgresoOmr.set('Contrastando respuestas con patrones de variantes oficiales...');
      } else {
        this.pasoActualProgresoOmr.set('Consolidando resultados y validando consistencia del lote...');
      }
    }, 250);
  }

  private _detenerProgresoCalificacionOmr(): void {
    if (this._intervaloProgresoOmr) {
      window.clearInterval(this._intervaloProgresoOmr);
      this._intervaloProgresoOmr = null;
    }
  }

  public ejecutarCalificacionOmr(): void {
    const item = this.evaluacionSeleccionadaOmr();
    const archivo = this.archivoOmrSeleccionado();
    if (!item || !archivo || this.procesandoCalificacionOmr()) return;

    this.procesandoCalificacionOmr.set(true);
    this.resultadoCalificacionOmr.set(null);
    this.errorCalificacionOmr.set(false);
    this.mensajeCalificacionOmr.set(null);
    this._iniciarProgresoCalificacionOmr();

    this._omrService.procesar(
      item.id,
      archivo,
      this.impresoraCalificacionOmr(),
      this.permitirCantidadDiferenteOmr(),
      this.reemplazarCalificacionesPreviasOmr()
    ).subscribe({
      next: aceptado => {
        this.reemplazarCalificacionesPreviasOmr.set(false);
        this._esperarResultadoCalificacionOmr(aceptado.jobId);
      },
      error: err => {
        this._detenerProgresoCalificacionOmr();
        this.procesandoCalificacionOmr.set(false);
        this.errorCalificacionOmr.set(true);
        this.mensajeCalificacionOmr.set(err?.error?.error || err?.error?.message || 'No se pudo enviar el escaneado al motor OMR.');
      }
    });
  }

  private _esperarResultadoCalificacionOmr(jobId: string): void {
    this._omrService.consultar(jobId).subscribe({
      next: resultado => {
        if (resultado.estado === 'EN_COLA') {
          window.setTimeout(() => this._esperarResultadoCalificacionOmr(jobId), 1200);
          return;
        }

        this._detenerProgresoCalificacionOmr();

        if (resultado.estado === 'COMPLETADO') {
          this.porcentajeProgresoOmr.set(100);
          this.pasoActualProgresoOmr.set('¡Procesamiento OMR completado con éxito!');
          window.setTimeout(() => {
            this.procesandoCalificacionOmr.set(false);
            const resultadoEnriquecido: OmrJobResponse = {
              ...resultado,
              resultados: this.enriquecerLecturasConVariante(resultado.resultados || [])
            };
            this.resultadoCalificacionOmr.set(resultadoEnriquecido);
            if (this.anulacionesOmr().length > 0) {
              this.recalcularLecturasConAnulaciones(this.anulacionesOmr());
            }
            this.filtroVarianteOmr.set('TODAS');
            this.edicionesOmr.set({});
            this.paginaPreviewOmr.set(null);
            this.paginasPreviewOcultas.set({});
            this.tabRespuestasOmr.set({});
            this.errorCalificacionOmr.set(false);
            this.mensajeCalificacionOmr.set('Lectura OMR completada. Revise cada página antes de pasar la evaluación a Calificado.');
          }, 450);
        } else {
          this.procesandoCalificacionOmr.set(false);
          this.resultadoCalificacionOmr.set(resultado);
          this.errorCalificacionOmr.set(true);
          this.mensajeCalificacionOmr.set(resultado.mensaje || 'El motor OMR no pudo completar la lectura.');
        }
      },
      error: () => {
        window.setTimeout(() => this._esperarResultadoCalificacionOmr(jobId), 1500);
      }
    });
  }

  public tabActualRespuestas(pagina: number): '1-40' | '41-60' {
    return this.tabRespuestasOmr()[pagina] || '1-40';
  }

  public cambiarTabRespuestas(pagina: number, tab: '1-40' | '41-60'): void {
    this.tabRespuestasOmr.update(actual => ({
      ...actual,
      [pagina]: tab
    }));
  }

  public preguntasColumna1(lectura: OmrLecturaResponse): number[] {
    return this.preguntasOmr(lectura).filter(p => p >= 1 && p <= 20);
  }

  public preguntasColumna2(lectura: OmrLecturaResponse): number[] {
    return this.preguntasOmr(lectura).filter(p => p >= 21 && p <= 40);
  }

  public preguntasColumna3(lectura: OmrLecturaResponse): number[] {
    return this.preguntasOmr(lectura).filter(p => p >= 41 && p <= 60);
  }

  public tienePreguntas41a60(lectura: OmrLecturaResponse): boolean {
    return this.preguntasColumna3(lectura).length > 0;
  }

  public cantidadRespuestasLeidas(lectura: OmrLecturaResponse): number {
    return this.preguntasOmr(lectura).filter(pregunta => !!this.respuestaOmr(lectura, pregunta)).length;
  }

  public preguntasOmr(lectura: OmrLecturaResponse): number[] {
    const preguntasDetectadas = Object.keys(lectura.respuestas || {})
      .map(numero => Number(numero))
      .filter(numero => Number.isFinite(numero));
    const preguntasDetalladas = (lectura.detalles || []).map(detalle => detalle.pregunta);
    const total = Math.max(lectura.totalReactivos || 30, ...preguntasDetectadas, ...preguntasDetalladas);
    return Array.from({ length: total }, (_, indice) => indice + 1);
  }

  public codigoOmr(lectura: OmrLecturaResponse): string {
    return this.edicionesOmr()[lectura.pagina]?.codigo ?? lectura.codigoEstudiante ?? '';
  }

  public respuestaOmr(lectura: OmrLecturaResponse, pregunta: number): string {
    const clave = this.claveRespuestaOmr(lectura, pregunta);
    const ediciones = this.edicionesRespuestasOmr();
    if (Object.prototype.hasOwnProperty.call(ediciones, clave)) {
      return ediciones[clave];
    }
    const respuestaDirecta = this.normalizarRespuestaOmr(lectura.respuestas?.[String(pregunta)]);
    if (respuestaDirecta) return respuestaDirecta;
    return this.normalizarRespuestaOmr(lectura.detalles?.find(detalle => detalle.pregunta === pregunta)?.respuesta);
  }

  private claveRespuestaOmr(lectura: OmrLecturaResponse, pregunta: number): string {
    return `${lectura.pagina}:${pregunta}`;
  }

  public respuestaOriginalOmr(lectura: OmrLecturaResponse, pregunta: number): string {
    const respuestaDirecta = this.normalizarRespuestaOmr(lectura.respuestas?.[String(pregunta)]);
    if (respuestaDirecta) return respuestaDirecta;
    return this.normalizarRespuestaOmr(lectura.detalles?.find(detalle => detalle.pregunta === pregunta)?.respuesta);
  }

  public puedeAjustarIncisosOmr(): boolean {
    const etapa = this.evaluacionSeleccionadaOmr()?.etapa;
    return (this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones() || this.esAdministradorSistema())
      && (etapa === 'Devuelto' || etapa === 'Pendiente de notas' || etapa === 'Calificado' || etapa === 'Confirmado');
  }

  public editarRespuestaOmr(lectura: OmrLecturaResponse, pregunta: number, respuesta: string): void {
    if (!this.puedeAjustarIncisosOmr()) return;
    const valor = this.normalizarRespuestaOmr(respuesta);
    this.edicionesRespuestasOmr.update(ediciones => ({
      ...ediciones,
      [this.claveRespuestaOmr(lectura, pregunta)]: valor
    }));
  }

  private tieneAjusteManualOmr(lectura: OmrLecturaResponse): boolean {
    return this.preguntasOmr(lectura).some(pregunta =>
      this.respuestaOmr(lectura, pregunta) !== this.respuestaOriginalOmr(lectura, pregunta));
  }

  private normalizarRespuestaOmr(valor: unknown): string {
    if (valor === null || valor === undefined) return '';
    const texto = Array.isArray(valor) ? valor.join('') : String(valor);
    const incisos = texto.toUpperCase().match(/[A-E]/g) || [];
    return [...new Set(incisos)].join('');
  }

  public obtenerVarianteEstudiante(lectura: OmrLecturaResponse): string {
    if (lectura.letraVariante && lectura.letraVariante.trim()) {
      return lectura.letraVariante.trim().toUpperCase();
    }
    const codigo = (this.codigoOmr(lectura) || lectura.codigoEstudiante || '').trim();
    if (!codigo) return '';

    const patron = this.patronGestionOmr() || this.patronCalificado();
    if (patron?.variantes) {
      for (const v of patron.variantes) {
        if (v.estudiantes?.some(e => e.codigoEstudiante === codigo)) {
          return v.letra.toUpperCase();
        }
      }
    }

    const mapeo = this.evaluacionSeleccionadaOmr()?.mapeoEstudiantes?.find(m => m.codigoEstudiante === codigo);
    if (mapeo?.letraVariante || mapeo?.variante) {
      return (mapeo.letraVariante || mapeo.variante).trim().toUpperCase();
    }

    return '';
  }

  public resumenVariantesLote(): Array<{ variante: string; conteo: number }> {
    const resultado = this.resultadoCalificacionOmr();
    if (!resultado?.resultados?.length) return [];
    const conteos = new Map<string, number>();
    for (const lectura of resultado.resultados) {
      const v = this.obtenerVarianteEstudiante(lectura) || 'S/V';
      conteos.set(v, (conteos.get(v) || 0) + 1);
    }
    return Array.from(conteos.entries())
      .map(([variante, conteo]) => ({ variante, conteo }))
      .sort((a, b) => a.variante.localeCompare(b.variante));
  }

  public lecturasOmrFiltradas(): OmrLecturaResponse[] {
    const todos = this.resultadoCalificacionOmr()?.resultados || [];
    const filtro = this.filtroVarianteOmr();
    if (filtro === 'TODAS') return todos;
    return todos.filter(l => (this.obtenerVarianteEstudiante(l) || 'S/V') === filtro);
  }

  public enriquecerLecturasConVariante(resultados: OmrLecturaResponse[]): OmrLecturaResponse[] {
    const patron = this.patronGestionOmr() || this.patronCalificado();
    const mapaCodigoVariante = new Map<string, string>();
    if (patron?.variantes) {
      for (const v of patron.variantes) {
        if (v.estudiantes) {
          for (const est of v.estudiantes) {
            if (est.codigoEstudiante) {
              mapaCodigoVariante.set(est.codigoEstudiante.trim(), v.letra.toUpperCase());
            }
          }
        }
      }
    }
    const mapeos = this.evaluacionSeleccionadaOmr()?.mapeoEstudiantes || [];
    for (const m of mapeos) {
      if (m.codigoEstudiante && (m.letraVariante || m.variante)) {
        mapaCodigoVariante.set(m.codigoEstudiante.trim(), (m.letraVariante || m.variante).trim().toUpperCase());
      }
    }

    return resultados.map(lectura => {
      const codigo = (this.codigoOmr(lectura) || lectura.codigoEstudiante || '').trim();
      const varDetectada = lectura.letraVariante || (codigo ? mapaCodigoVariante.get(codigo) : null);
      if (varDetectada && varDetectada !== lectura.letraVariante) {
        return { ...lectura, letraVariante: varDetectada };
      }
      return lectura;
    });
  }

  public respuestaCorrectaOmr(lectura: OmrLecturaResponse, pregunta: number): string {
    const detalleClave = this.normalizarRespuestaOmr(lectura.detalles?.find(detalle => detalle.pregunta === pregunta)?.respuestaCorrecta);
    if (detalleClave) return detalleClave;
    const varEst = this.obtenerVarianteEstudiante(lectura);
    if (varEst) {
      const patron = this.patronGestionOmr() || this.patronCalificado();
      const varianteObj = patron?.variantes?.find(v => v.letra.toUpperCase() === varEst.toUpperCase());
      if (varianteObj?.respuestas?.[String(pregunta)]) {
        return this.normalizarRespuestaOmr(varianteObj.respuestas[String(pregunta)]);
      }
    }
    return '';
  }

  public estadoPreguntaOmr(lectura: OmrLecturaResponse, pregunta: number): string {
    if (this.preguntaAnuladaOmr(lectura, pregunta)) return 'ANULADA';
    const respuesta = this.respuestaOmr(lectura, pregunta).trim().toUpperCase();
    if (!respuesta) return 'EN_BLANCO';
    if (respuesta.length > 1) return 'DOBLE_MARCA';
    const detalle = lectura.detalles?.find(item => item.pregunta === pregunta);
    const correcta = this.normalizarRespuestaOmr(detalle?.respuestaCorrecta);
    if (correcta) {
      return respuesta === correcta ? 'CORRECTA' : 'INCORRECTA';
    }
    return detalle?.estado || 'LEIDA';
  }

  public etiquetaEstadoPreguntaOmr(lectura: OmrLecturaResponse, pregunta: number): string {
    const estado = this.estadoPreguntaOmr(lectura, pregunta);
    return {
      CORRECTA: 'Correcta',
      INCORRECTA: 'Incorrecta',
      DOBLE_MARCA: 'Doble',
      EN_BLANCO: 'Blanco',
      SIN_PATRON: 'Sin patrón',
      LEIDA: 'Leída',
      ANULADA: 'Anulada'
    }[estado] || estado;
  }

  public puedeGestionarPatronYAnulaciones(): boolean {
    const etapa = this.evaluacionSeleccionadaOmr()?.etapa;
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones())
      && (etapa === 'Devuelto' || etapa === 'Pendiente de notas' || etapa === 'Calificado' || etapa === 'Confirmado');
  }

  public puedeGestionarAnulacionOmr(): boolean {
    const etapa = this.evaluacionSeleccionadaOmr()?.etapa;
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones())
      && (etapa === 'Devuelto' || etapa === 'Pendiente de notas' || etapa === 'Calificado' || etapa === 'Confirmado');
  }

  public abrirGestionPatronesYAnulacionesModal(): void {
    const item = this.evaluacionSeleccionadaOmr();
    if (!item) return;
    this.dialogGestionPatronesAnulaciones.set(true);
    this.cargarPatronGestion(item.id);
  }

  public cerrarGestionPatronesAnulaciones(): void {
    this.dialogGestionPatronesAnulaciones.set(false);
    this.errorPatronGestion.set(null);
  }

  public cargarPatronGestion(rolId: string): void {
    this.cargandoPatronGestion.set(true);
    this.errorPatronGestion.set(null);
    this._omrService.consultarPatronCalificado(rolId).subscribe({
      next: patron => {
        this.patronGestionOmr.set(patron);
        this.cargandoPatronGestion.set(false);
        if (patron?.variantes?.length && !patron.variantes.some(v => v.letra === this.varianteActivaGestion())) {
          this.varianteActivaGestion.set(patron.variantes[0].letra);
        }
        const actual = this.resultadoCalificacionOmr();
        if (actual?.resultados?.length) {
          this.resultadoCalificacionOmr.set({
            ...actual,
            resultados: this.enriquecerLecturasConVariante(actual.resultados)
          });
        }
      },
      error: err => {
        this.cargandoPatronGestion.set(false);
        this.errorPatronGestion.set(err?.error?.message || 'No se pudo consultar el patrón oficial de la evaluación.');
      }
    });

    this._omrService.listarAnulaciones(rolId).subscribe({
      next: anulaciones => {
        this.anulacionesOmr.set(anulaciones || []);
      }
    });
  }

  public varianteGestionActual(): PatronCalificadoVariante | undefined {
    const patron = this.patronGestionOmr();
    if (!patron?.variantes) return undefined;
    return patron.variantes.find(v => v.letra === this.varianteActivaGestion()) || patron.variantes[0];
  }

  public preguntasDeVarianteGestion(): number[] {
    const v = this.varianteGestionActual();
    if (!v) return [];
    const total = v.totalPreguntas || (v.respuestas ? Object.keys(v.respuestas).length : 30);
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  public claveOficialEnVarianteGestion(pregunta: number): string {
    const v = this.varianteGestionActual();
    return v?.respuestas ? (v.respuestas[String(pregunta)] || v.respuestas[pregunta as any] || '—') : '—';
  }

  public esPreguntaAnuladaEnVarianteGestion(pregunta: number): boolean {
    const letra = this.varianteActivaGestion();
    return this.anulacionesOmr().some(an =>
      an.activo && an.letraVariante.toUpperCase() === letra.toUpperCase() && an.numeroPregunta === pregunta
    );
  }

  public motivoAnulacionEnVarianteGestion(pregunta: number): string {
    const letra = this.varianteActivaGestion();
    const an = this.anulacionesOmr().find(item =>
      item.activo && item.letraVariante.toUpperCase() === letra.toUpperCase() && item.numeroPregunta === pregunta
    );
    return an?.motivo || '';
  }

  public conteoAnuladasEnVarianteGestion(letraVariante: string): number {
    return this.anulacionesOmr().filter(an =>
      an.activo && an.letraVariante.toUpperCase() === letraVariante.toUpperCase()
    ).length;
  }

  public conteoPreguntasValidasEnVarianteGestion(variante: PatronCalificadoVariante | undefined): number {
    if (!variante) return 0;
    const total = variante.totalPreguntas || (variante.respuestas ? Object.keys(variante.respuestas).length : 30);
    const anuladas = this.conteoAnuladasEnVarianteGestion(variante.letra);
    return Math.max(0, total - anuladas);
  }

  public abrirEdicionClaveDesdePatron(pregunta: number): void {
    const variante = this.varianteActivaGestion();
    const claveActual = this.claveOficialEnVarianteGestion(pregunta);
    const item = this.evaluacionSeleccionadaOmr();
    this.preguntaSeleccionadaClaveOmr.set({
      variante,
      numeroPregunta: pregunta,
      claveActual: claveActual === '—' ? '' : claveActual
    });
    this.nuevaClaveOmr.set(claveActual === '—' ? '' : claveActual);
    this.propagarClaveOmr.set(true);
    this.motivoEdicionClaveOmr.set('');
    this.variantesVinculadasClave.set([]);
    this.cargandoVariantesVinculadasClave.set(true);
    this.dialogEditarClaveOmr.set(true);

    if (item) {
      this._omrService.consultarVariantesVinculadas(item.id, variante, pregunta).subscribe({
        next: resumen => {
          this.variantesVinculadasClave.set(resumen.variantesVinculadas || []);
          this.cargandoVariantesVinculadasClave.set(false);
        },
        error: () => {
          this.variantesVinculadasClave.set([]);
          this.cargandoVariantesVinculadasClave.set(false);
        }
      });
    } else {
      this.cargandoVariantesVinculadasClave.set(false);
    }
  }

  public abrirAnulacionDesdePatron(pregunta: number): void {
    const variante = this.varianteActivaGestion();
    this.preguntaSeleccionadaAnulacionOmr.set({ letraVariante: variante, pregunta });
    this.motivoAnulacionOmr = '';
    this.propagarAnulacionOmr.set(true);
    this.variantesVinculadasAnulacion.set([]);
    this.cargandoVariantesVinculadasAnulacion.set(true);
    this.dialogAnulacionOmr.set(true);

    const item = this.evaluacionSeleccionadaOmr();
    if (item && variante) {
      this._omrService.consultarVariantesVinculadas(item.id, variante, pregunta).subscribe({
        next: resumen => {
          this.variantesVinculadasAnulacion.set(resumen.variantesVinculadas || []);
          this.cargandoVariantesVinculadasAnulacion.set(false);
        },
        error: () => {
          this.variantesVinculadasAnulacion.set([]);
          this.cargandoVariantesVinculadasAnulacion.set(false);
        }
      });
    } else {
      this.cargandoVariantesVinculadasAnulacion.set(false);
    }
  }

  public reactivarPreguntaDesdePatron(pregunta: number): void {
    const variante = this.varianteActivaGestion();
    const item = this.evaluacionSeleccionadaOmr();
    if (!item || this.guardandoAnulacionOmr()) return;

    this._feedback.confirmar(
      `La pregunta ${pregunta} de la variante ${variante} está anulada. ¿Desea reactivarla para que vuelva a computar en la calificación?`,
      'Reactivar pregunta OMR', 'warning', 'Reactivar'
    ).then(confirmado => {
      if (!confirmado) return;
      this.guardandoAnulacionOmr.set(true);
      this._omrService.reactivarPregunta(item.id, variante, pregunta).subscribe({
        next: () => {
          const restantes = this.anulacionesOmr().filter(actual =>
            !(actual.letraVariante.toUpperCase() === variante.toUpperCase() && actual.numeroPregunta === pregunta)
          );
          this.anulacionesOmr.set(restantes);
          this.cargarPatronGestion(item.id);
          this.recalibrarLoteCompletoConPatronActual();
          this.guardandoAnulacionOmr.set(false);
          this._mostrarToast(`Pregunta ${pregunta} de la variante ${variante} reactivada.`);
        },
        error: err => {
          this.guardandoAnulacionOmr.set(false);
          this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo reactivar la pregunta.', 'error');
        }
      });
    });
  }

  public buscarAnulacionOmr(lectura: OmrLecturaResponse, pregunta: number): AnulacionPreguntaOmr | undefined {
    const variante = (this.obtenerVarianteEstudiante(lectura) || lectura.letraVariante || '').toUpperCase();
    return this.anulacionesOmr().find(item => item.letraVariante.toUpperCase() === variante
      && item.numeroPregunta === pregunta && item.activo);
  }

  public preguntaAnuladaOmr(lectura: OmrLecturaResponse, pregunta: number): boolean {
    return !!this.buscarAnulacionOmr(lectura, pregunta);
  }

  public gestionarAnulacionOmr(lectura: OmrLecturaResponse, pregunta: number): void {
    if (!this.puedeGestionarAnulacionOmr()) return;
    const anulacion = this.buscarAnulacionOmr(lectura, pregunta);
    const varEst = this.obtenerVarianteEstudiante(lectura) || lectura.letraVariante || 'A';
    if (anulacion) {
      this._feedback.confirmar(
        `La pregunta ${pregunta} de la variante ${anulacion.letraVariante || varEst} está anulada. ¿Desea reactivarla?`,
        'Reactivar pregunta OMR', 'warning', 'Reactivar'
      ).then(confirmado => {
        if (!confirmado) return;
        const item = this.evaluacionSeleccionadaOmr();
        if (!item || this.guardandoAnulacionOmr()) return;
        this.guardandoAnulacionOmr.set(true);
        this._omrService.reactivarPregunta(item.id, anulacion.letraVariante, anulacion.numeroPregunta).subscribe({
          next: () => {
            const restantes = this.anulacionesOmr().filter(actual => actual.id !== anulacion.id);
            this.anulacionesOmr.set(restantes);
            this.cargarPatronGestion(item.id);
            this.recalibrarLoteCompletoConPatronActual();
            this.guardandoAnulacionOmr.set(false);
            this._mostrarToast(`Pregunta ${pregunta} de la variante ${anulacion.letraVariante || varEst} reactivada.`);
          },
          error: err => {
            this.guardandoAnulacionOmr.set(false);
            this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo reactivar la pregunta.', 'error');
          }
        });
      });
      return;
    }
    this.preguntaSeleccionadaAnulacionOmr.set({ lectura, letraVariante: varEst, pregunta });
    this.motivoAnulacionOmr = '';
    this.propagarAnulacionOmr.set(true);
    this.variantesVinculadasAnulacion.set([]);
    this.cargandoVariantesVinculadasAnulacion.set(true);
    this.dialogAnulacionOmr.set(true);

    const item = this.evaluacionSeleccionadaOmr();
    if (item && varEst) {
      this._omrService.consultarVariantesVinculadas(item.id, varEst, pregunta).subscribe({
        next: resumen => {
          this.variantesVinculadasAnulacion.set(resumen.variantesVinculadas || []);
          this.cargandoVariantesVinculadasAnulacion.set(false);
        },
        error: () => {
          this.variantesVinculadasAnulacion.set([]);
          this.cargandoVariantesVinculadasAnulacion.set(false);
        }
      });
    } else {
      this.cargandoVariantesVinculadasAnulacion.set(false);
    }
  }

  public cerrarDialogoAnulacionOmr(): void {
    if (this.guardandoAnulacionOmr()) return;
    this.dialogAnulacionOmr.set(false);
    this.preguntaSeleccionadaAnulacionOmr.set(null);
    this.motivoAnulacionOmr = '';
    this.variantesVinculadasAnulacion.set([]);
    this.cargandoVariantesVinculadasAnulacion.set(false);
  }

  public confirmarAnulacionOmr(): void {
    const item = this.evaluacionSeleccionadaOmr();
    const seleccion = this.preguntaSeleccionadaAnulacionOmr();
    const motivo = this.motivoAnulacionOmr.trim();
    if (!item || !seleccion || motivo.length < 5 || this.guardandoAnulacionOmr()) return;
    const letraVariante = seleccion.letraVariante || (seleccion.lectura ? this.obtenerVarianteEstudiante(seleccion.lectura) : '') || seleccion.lectura?.letraVariante || 'A';
    this.guardandoAnulacionOmr.set(true);
    this._omrService.anularPregunta(item.id, {
      letraVariante,
      numeroPregunta: seleccion.pregunta,
      motivo,
      propagarVariantes: this.propagarAnulacionOmr()
    }).subscribe({
      next: anulacion => {
        this._omrService.listarAnulaciones(item.id).subscribe({
          next: items => {
            const list = items || [];
            this.anulacionesOmr.set(list);
            this.recalibrarLoteCompletoConPatronActual();
          }
        });
        this.cargarPatronGestion(item.id);
        this.guardandoAnulacionOmr.set(false);
        this.cerrarDialogoAnulacionOmr();
        const countPropagadas = anulacion.anulacionesPropagadas?.length || 0;
        const infoPropagada = countPropagadas > 0
          ? ` y propagada a ${countPropagadas} variante(s) vinculada(s)`
          : '';
        this._mostrarToast(`Pregunta ${seleccion.pregunta} de la variante ${letraVariante} anulada${infoPropagada}.`);
      },
      error: err => {
        this.guardandoAnulacionOmr.set(false);
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo anular la pregunta.', 'error');
      }
    });
  }

  private recalcularLecturasConAnulaciones(anulacionesActuales: AnulacionPreguntaOmr[]): void {
    const mapaAnuladas = new Map<string, Set<number>>();
    for (const an of anulacionesActuales) {
      if (!an.activo) continue;
      const v = (an.letraVariante || '').toUpperCase();
      if (!mapaAnuladas.has(v)) {
        mapaAnuladas.set(v, new Set());
      }
      mapaAnuladas.get(v)!.add(an.numeroPregunta);
    }

    this.resultadoCalificacionOmr.update(res => {
      if (!res || !res.resultados) return res;
      return {
        ...res,
        resultados: res.resultados.map(lectura => {
          if (lectura.estadoCalificacion === 'ANULADO') return lectura;
          const variante = (this.obtenerVarianteEstudiante(lectura) || lectura.letraVariante || '').toUpperCase();
          const anuladasSet = mapaAnuladas.get(variante) || new Set<number>();

          const totalBase = (lectura.detalles && lectura.detalles.length > 0)
            ? lectura.detalles.length
            : (lectura.totalReactivos || 30);

          const preguntasValidas = Array.from({ length: totalBase }, (_, i) => i + 1)
            .filter(p => !anuladasSet.has(p));

          const totalValidas = preguntasValidas.length;
          let aciertos = 0;
          let blancos = 0;
          let dobles = 0;

          for (const p of preguntasValidas) {
            const resp = this.respuestaOmr(lectura, p).trim().toUpperCase();
            const corr = this.respuestaCorrectaOmr(lectura, p).trim().toUpperCase();
            if (!resp) {
              blancos++;
            } else if (resp.length > 1) {
              dobles++;
            } else if (corr && resp === corr) {
              aciertos++;
            }
          }

          const fallos = Math.max(0, totalValidas - aciertos - blancos);
          const nota60 = totalValidas > 0 ? Math.round((aciertos * 60 / totalValidas) * 100) / 100 : 0;
          const nota100 = totalValidas > 0 ? Math.round((aciertos * 100 / totalValidas) * 100) / 100 : 0;

          return {
            ...lectura,
            letraVariante: lectura.letraVariante || (variante ? variante : null),
            totalReactivos: totalValidas,
            aciertos,
            fallos,
            blancos,
            doblesMarcas: dobles,
            notaSobre60: nota60,
            notaSobre100: nota100,
            estadoCalificacion: nota100 >= 51 ? 'APROBADO' : 'REPROBADO'
          };
        })
      };
    });
  }

  // --- EDICIÓN DE CLAVE PATRÓN OFICIAL (CORRECCIÓN CLAVE DOCENTE) ---
  public puedeEditarClaveOficial(): boolean {
    const etapa = this.evaluacionSeleccionadaOmr()?.etapa;
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones())
      && (etapa === 'Devuelto' || etapa === 'Pendiente de notas' || etapa === 'Calificado' || etapa === 'Confirmado');
  }

  public abrirEdicionClave(lectura: OmrLecturaResponse, pregunta: number): void {
    if (!this.puedeEditarClaveOficial()) return;
    const item = this.evaluacionSeleccionadaOmr();
    const variante = this.obtenerVarianteEstudiante(lectura) || lectura.letraVariante || 'A';
    const claveActual = this.respuestaCorrectaOmr(lectura, pregunta) || '';
    this.preguntaSeleccionadaClaveOmr.set({
      lectura,
      variante,
      numeroPregunta: pregunta,
      claveActual
    });
    this.nuevaClaveOmr.set(claveActual);
    this.propagarClaveOmr.set(true);
    this.motivoEdicionClaveOmr.set('');
    this.variantesVinculadasClave.set([]);
    this.cargandoVariantesVinculadasClave.set(true);
    this.dialogEditarClaveOmr.set(true);

    if (item) {
      this._omrService.consultarVariantesVinculadas(item.id, variante, pregunta).subscribe({
        next: resumen => {
          this.variantesVinculadasClave.set(resumen.variantesVinculadas || []);
          this.cargandoVariantesVinculadasClave.set(false);
        },
        error: () => {
          this.variantesVinculadasClave.set([]);
          this.cargandoVariantesVinculadasClave.set(false);
        }
      });
    } else {
      this.cargandoVariantesVinculadasClave.set(false);
    }
  }

  public cerrarEdicionClave(): void {
    if (this.guardandoEdicionClaveOmr()) return;
    this.dialogEditarClaveOmr.set(false);
    this.preguntaSeleccionadaClaveOmr.set(null);
    this.motivoEdicionClaveOmr.set('');
    this.variantesVinculadasClave.set([]);
    this.cargandoVariantesVinculadasClave.set(false);
  }

  public confirmarEdicionClave(): void {
    const item = this.evaluacionSeleccionadaOmr();
    const seleccion = this.preguntaSeleccionadaClaveOmr();
    const nuevaClave = this.nuevaClaveOmr().trim().toUpperCase();
    const motivo = this.motivoEdicionClaveOmr().trim();
    if (!item || !seleccion || !nuevaClave || motivo.length < 5 || this.guardandoEdicionClaveOmr()) return;

    this.guardandoEdicionClaveOmr.set(true);
    this._omrService.corregirClavePatron(item.id, {
      letraVariante: seleccion.variante,
      numeroPregunta: seleccion.numeroPregunta,
      nuevaClave,
      propagarVariantes: this.propagarClaveOmr(),
      motivo
    }).subscribe({
      next: resp => {
        this.guardandoEdicionClaveOmr.set(false);
        this.cerrarEdicionClave();
        this._mostrarToast(resp.mensaje || 'Clave oficial actualizada y notas recalculadas con éxito.');
        this.resultadoCalificacionOmr.update(res => {
          if (!res || !res.resultados) return res;
          return {
            ...res,
            resultados: res.resultados.map(p => {
              if (p.letraVariante === seleccion.variante || this.propagarClaveOmr()) {
                return {
                  ...p,
                  detalles: (p.detalles || []).map(d => {
                    if (d.pregunta === seleccion.numeroPregunta) {
                      return { ...d, respuestaCorrecta: nuevaClave };
                    }
                    return d;
                  })
                };
              }
              return p;
            })
          };
        });
        this.cargarPatronGestion(item.id);
        this.recalibrarLoteCompletoConPatronActual();
      },
      error: err => {
        this.guardandoEdicionClaveOmr.set(false);
        this._mostrarToast(err?.error?.message || 'No se pudo actualizar la clave oficial.', 'error');
      }
    });
  }

  public recalibrarLoteCompletoConPatronActual(mostrarToastExito: boolean = false): void {
    const res = this.resultadoCalificacionOmr();
    if (!res || !res.resultados || res.resultados.length === 0) {
      if (mostrarToastExito) {
        this._mostrarToast('No hay cartillas procesadas en memoria para recalibrar.', 'info');
      }
      return;
    }

    this.recalibrandoLoteMemoria.set(true);
    const patron = this.patronGestionOmr() || this.patronCalificado();

    const mapaAnuladas = new Map<string, Set<number>>();
    for (const an of this.anulacionesOmr()) {
      if (!an.activo) continue;
      const v = (an.letraVariante || '').toUpperCase();
      if (!mapaAnuladas.has(v)) {
        mapaAnuladas.set(v, new Set());
      }
      mapaAnuladas.get(v)!.add(an.numeroPregunta);
    }

    const mapaClavesPorVariante = new Map<string, Record<string, string>>();
    if (patron?.variantes) {
      for (const v of patron.variantes) {
        if (v.letra && v.respuestas) {
          mapaClavesPorVariante.set(v.letra.toUpperCase(), v.respuestas);
        }
      }
    }

    this.resultadoCalificacionOmr.update(actual => {
      if (!actual || !actual.resultados) return actual;

      const recalibrados = actual.resultados.map(lectura => {
        if (lectura.estadoCalificacion === 'ANULADO') return lectura;

        const variante = (this.obtenerVarianteEstudiante(lectura) || lectura.letraVariante || 'A').toUpperCase();
        const clavesVariante = mapaClavesPorVariante.get(variante) || {};
        const anuladasSet = mapaAnuladas.get(variante) || new Set<number>();

        let detallesActualizados = lectura.detalles || [];
        if (Object.keys(clavesVariante).length > 0) {
          detallesActualizados = detallesActualizados.map(d => {
            const claveActualizada = clavesVariante[String(d.pregunta)];
            return claveActualizada ? { ...d, respuestaCorrecta: claveActualizada } : d;
          });
        }

        const totalBase = (detallesActualizados.length > 0)
          ? detallesActualizados.length
          : (lectura.totalReactivos || 30);

        const preguntasValidas = Array.from({ length: totalBase }, (_, i) => i + 1)
          .filter(p => !anuladasSet.has(p));

        const totalValidas = preguntasValidas.length;
        let aciertos = 0;
        let blancos = 0;
        let dobles = 0;

        for (const p of preguntasValidas) {
          const resp = this.respuestaOmr(lectura, p).trim().toUpperCase();
          const corr = (clavesVariante[String(p)] || this.respuestaCorrectaOmr({ ...lectura, detalles: detallesActualizados }, p) || '').trim().toUpperCase();

          if (!resp) {
            blancos++;
          } else if (resp.length > 1) {
            dobles++;
          } else if (corr && resp === corr) {
            aciertos++;
          }
        }

        const fallos = Math.max(0, totalValidas - aciertos - blancos);
        const nota60 = totalValidas > 0 ? Math.round((aciertos * 60 / totalValidas) * 100) / 100 : 0;
        const nota100 = totalValidas > 0 ? Math.round((aciertos * 100 / totalValidas) * 100) / 100 : 0;

        return {
          ...lectura,
          letraVariante: lectura.letraVariante || variante,
          detalles: detallesActualizados,
          totalReactivos: totalValidas,
          aciertos,
          fallos,
          blancos,
          doblesMarcas: dobles,
          notaSobre60: nota60,
          notaSobre100: nota100,
          estadoCalificacion: nota100 >= 51 ? 'APROBADO' : 'REPROBADO'
        };
      });

      return {
        ...actual,
        resultados: recalibrados
      };
    });

    this.recalibrandoLoteMemoria.set(false);
    if (mostrarToastExito) {
      this._mostrarToast(`Notas recalibradas con éxito (${res.resultados.length} cartillas actualizadas en memoria).`);
    }
  }

  // --- RECALIFICACIÓN OMR (VOLVER A CALIFICAR) ---
  public abrirModalRecalificar(item: EvaluacionItemUI): void {
    if (!this.puedeRecalificar(item)) return;
    this.evaluacionSeleccionadaRecalificar.set(item);
    this.motivoRecalificarOmr.set('');
    this.guardandoRecalificarOmr.set(false);
    this.dialogRecalificarOmr.set(true);
  }

  public cerrarModalRecalificar(): void {
    if (this.guardandoRecalificarOmr()) return;
    this.dialogRecalificarOmr.set(false);
    this.evaluacionSeleccionadaRecalificar.set(null);
    this.motivoRecalificarOmr.set('');
  }

  public confirmarRecalificar(): void {
    const item = this.evaluacionSeleccionadaRecalificar();
    const motivo = this.motivoRecalificarOmr().trim();
    if (!item || motivo.length < 5 || this.guardandoRecalificarOmr()) return;

    this.guardandoRecalificarOmr.set(true);
    this._omrService.recalificarEvaluacion(item.id, { motivo }).subscribe({
      next: notasActualizadas => {
        this.guardandoRecalificarOmr.set(false);
        this.cerrarModalRecalificar();
        this._mostrarToast(`Evaluación ${item.codigo} recalificada exitosamente (${notasActualizadas.length} calificaciones recalculadas).`);
        if (this.dialogNotasOmr() && this.evaluacionSeleccionadaNotas()?.id === item.id) {
          this.notasOmr.set(notasActualizadas);
        }
      },
      error: err => {
        this.guardandoRecalificarOmr.set(false);
        this._mostrarToast(err?.error?.message || 'Error al recalificar la evaluación.', 'error');
      }
    });
  }

  // --- ANULACIÓN INDIVIDUAL DE EXAMEN DE ESTUDIANTE ---
  public puedeAnularExamenEstudiante(): boolean {
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones());
  }

  public async quitarCalificacionOmrEstudiante(nota: CalificacionOmrResponse): Promise<void> {
    const item = this.evaluacionSeleccionadaNotas();
    if (!item || !nota.codigoEstudiante || this.eliminandoCalificacionOmrCodigo()) return;

    const confirmar = await this._feedback.confirmar(
      `¿Está seguro de eliminar la lectura OMR de ${nota.codigoEstudiante} (${nota.estudianteNombreCompleto || 'Estudiante'})? El estudiante volverá a quedar como SIN NOTA / AUSENTE.`,
      'Quitar calificación OMR errónea',
      'warning',
      'Quitar calificación'
    );
    if (!confirmar) return;

    this.eliminandoCalificacionOmrCodigo.set(nota.codigoEstudiante);
    this._omrService.eliminarCalificacionEstudiante(item.id, nota.codigoEstudiante).subscribe({
      next: () => {
        this.eliminandoCalificacionOmrCodigo.set(null);
        this._mostrarToast(`Calificación eliminada para ${nota.codigoEstudiante}. Quedó sin nota registrada.`);
        this._omrService.listarCalificaciones(item.id).subscribe({
          next: notas => this.notasOmr.set(notas)
        });
      },
      error: err => {
        this.eliminandoCalificacionOmrCodigo.set(null);
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo quitar la calificación OMR.', 'error');
      }
    });
  }

  public abrirAnulacionExamenEstudiante(estudiante: { codigo: string; nombre?: string; anulado: boolean; pagina?: number; calificacionId?: number }): void {
    if (!this.puedeAnularExamenEstudiante()) return;
    this.estudianteSeleccionadoAnulacion.set(estudiante);
    this.motivoAnulacionExamenEstudiante.set('');
    this.guardandoAnulacionExamenEstudiante.set(false);
    this.dialogAnularExamenEstudiante.set(true);
  }

  public cerrarAnulacionExamenEstudiante(): void {
    if (this.guardandoAnulacionExamenEstudiante()) return;
    this.dialogAnularExamenEstudiante.set(false);
    this.estudianteSeleccionadoAnulacion.set(null);
    this.motivoAnulacionExamenEstudiante.set('');
  }

  public confirmarAnulacionExamenEstudiante(): void {
    const est = this.estudianteSeleccionadoAnulacion();
    const motivo = this.motivoAnulacionExamenEstudiante().trim();
    const item = this.evaluacionSeleccionadaOmr() || this.evaluacionSeleccionadaNotas();
    if (!est || !item || this.guardandoAnulacionExamenEstudiante()) return;

    const anular = !est.anulado;
    if (anular && motivo.length < 5) return;

    this.guardandoAnulacionExamenEstudiante.set(true);
    this._omrService.anularExamenEstudiante(item.id, est.codigo, anular, motivo).subscribe({
      next: calificacion => {
        this.guardandoAnulacionExamenEstudiante.set(false);
        this.cerrarAnulacionExamenEstudiante();
        this._mostrarToast(`Examen de ${est.codigo} ${anular ? 'marcado como ANULADO (0/60)' : 'restaurado y recalculado'}.`);

        if (this.dialogNotasOmr()) {
          this.notasOmr.update(notas => notas.map(n => n.codigoEstudiante === est.codigo ? calificacion : n));
        }
        if (this.resultadoCalificacionOmr() && est.pagina !== undefined) {
          this.resultadoCalificacionOmr.update(res => {
            if (!res || !res.resultados) return res;
            return {
              ...res,
              resultados: res.resultados.map(p => p.pagina === est.pagina ? {
                ...p,
                estadoCalificacion: calificacion.estadoCalificacion,
                notaSobre60: calificacion.notaSobre60,
                notaSobre100: calificacion.notaSobre100,
                aciertos: calificacion.aciertos
              } : p)
            };
          });
        }
      },
      error: err => {
        this.guardandoAnulacionExamenEstudiante.set(false);
        this._mostrarToast(err?.error?.message || 'Error al cambiar estado de anulación del examen.', 'error');
      }
    });
  }

  // --- REPROGRAMACIÓN ORAL DE CALIFICACIONES OMR ---
  public puedeRegistrarReprogramacion(): boolean {
    return (this.esAdministradorSistema() || this.esResponsableEvaluaciones() || this.esPersonalEvaluaciones());
  }

  public alCambiarNota100(valor: any): void {
    const num = valor !== null && valor !== undefined && valor !== '' ? Number(valor) : null;
    this.reprogramacionNota100.set(num);
    if (num !== null && !isNaN(num)) {
      const n60 = Math.round(num * 0.6 * 100) / 100;
      this.reprogramacionNota60.set(n60);
    } else {
      this.reprogramacionNota60.set(null);
    }
  }

  public alCambiarNota60(valor: any): void {
    const num = valor !== null && valor !== undefined && valor !== '' ? Number(valor) : null;
    this.reprogramacionNota60.set(num);
    if (num !== null && !isNaN(num)) {
      const n100 = Math.round((num * 100 / 60) * 100) / 100;
      this.reprogramacionNota100.set(n100);
    } else {
      this.reprogramacionNota100.set(null);
    }
  }

  public abrirModalReprogramar(nota: CalificacionOmrResponse): void {
    if (!this.puedeRegistrarReprogramacion()) return;
    const fechaDefecto = nota.fechaExamenReprogramado || new Date().toISOString().substring(0, 10);
    this.estudianteSeleccionadoReprogramar.set({
      codigo: nota.codigoEstudiante,
      nombre: nota.estudianteNombreCompleto,
      variante: nota.letraVariante,
      nota60: nota.notaSobre60,
      nota100: nota.notaSobre100,
      esReprogramado: nota.esReprogramado,
      fechaExamenReprogramado: nota.fechaExamenReprogramado,
      motivo: nota.motivoReprogramacion,
      comprobante: nota.comprobanteReprogramacion,
      observaciones: nota.observacionReprogramacion
    });
    this.reprogramacionCodigoEstudiante.set(nota.codigoEstudiante);
    this.reprogramacionFechaExamen.set(fechaDefecto);
    this.reprogramacionNota100.set(nota.esReprogramado ? nota.notaSobre100 : null);
    const motivoDefecto = !nota.id && !nota.esReprogramado
      ? 'Rezagado incorporado por toma de grupos tardía'
      : (nota.motivoReprogramacion || 'Examen oral tomado por docente tras cancelación de arancel de reprogramación');
    this.reprogramacionMotivo.set(motivoDefecto);
    this.reprogramacionComprobante.set(nota.comprobanteReprogramacion || '');
    this.reprogramacionObservaciones.set(nota.observacionReprogramacion || '');
    this.dialogReprogramarEstudiante.set(true);
  }

  public abrirModalReprogramarDocente(nota: NotaDocenteSinCartilla): void {
    if (!this.puedeRegistrarReprogramacion()) return;
    const fechaDefecto = nota.fechaExamenReprogramado || new Date().toISOString().substring(0, 10);
    this.estudianteSeleccionadoReprogramar.set({
      codigo: nota.codigoEstudiante,
      nombre: nota.estudianteNombreCompleto,
      variante: '',
      nota60: nota.notaSobre60 ?? undefined,
      nota100: nota.notaSobre100 ?? undefined,
      esReprogramado: !!nota.esReprogramado,
      fechaExamenReprogramado: nota.fechaExamenReprogramado,
      motivo: nota.motivoReprogramacion,
      comprobante: nota.comprobanteReprogramacion,
      observaciones: nota.observacionReprogramacion
    });
    this.reprogramacionCodigoEstudiante.set(nota.codigoEstudiante);
    this.reprogramacionFechaExamen.set(fechaDefecto);
    this.reprogramacionNota100.set(nota.esReprogramado ? (nota.notaSobre100 ?? null) : null);
    this.reprogramacionNota60.set(nota.esReprogramado ? (nota.notaSobre60 ?? null) : null);
    const motivoDefecto = nota.motivoReprogramacion || 'Examen reprogramado tomado por docente tras cancelación de arancel / autorización académica';
    this.reprogramacionMotivo.set(motivoDefecto);
    this.reprogramacionComprobante.set(nota.comprobanteReprogramacion || '');
    this.reprogramacionObservaciones.set(nota.observacionReprogramacion || '');
    this.dialogReprogramarEstudiante.set(true);
  }

  public abrirModalReprogramarNuevaDocente(): void {
    if (!this.puedeRegistrarReprogramacion()) return;
    const item = this.evaluacionSeleccionadaNotasDocente();
    if (!item) return;

    this.estudianteSeleccionadoReprogramar.set(null);
    this.reprogramacionCodigoEstudiante.set('');
    this.reprogramacionFechaExamen.set(new Date().toISOString().substring(0, 10));
    this.reprogramacionNota100.set(null);
    this.reprogramacionNota60.set(null);
    this.reprogramacionMotivo.set('Examen reprogramado tomado por docente tras cancelación de arancel / autorización académica');
    this.reprogramacionComprobante.set('');
    this.reprogramacionObservaciones.set('');
    this.cargandoNominaReprogramacion.set(true);
    this.dialogReprogramarEstudiante.set(true);

    if (this.notasDocente().length > 0) {
      const nomina: EstudianteNominaOmr[] = this.notasDocente().map(n => ({
        codigoEstudiante: n.codigoEstudiante,
        nombreCompleto: n.estudianteNombreCompleto,
        letraVariante: '',
        yaCalificado: n.notaSobre60 !== null && n.notaSobre60 !== undefined,
        esReprogramado: !!n.esReprogramado,
        notaSobre60: n.notaSobre60 ?? undefined,
        notaSobre100: n.notaSobre100 ?? undefined,
        estadoCalificacion: (n.notaSobre100 ?? 0) >= 51 ? 'APROBADO' : ((n.notaSobre60 !== null && n.notaSobre60 !== undefined) ? 'REPROBADO' : 'SIN_CALIFICACION'),
        fechaExamenReprogramado: n.fechaExamenReprogramado,
        sincronizadoSea: n.sincronizadoSea
      }));
      this.nominaEstudiantesReprogramacion.set(nomina);
      this.cargandoNominaReprogramacion.set(false);
    } else {
      this._sinCartillaService.listarNotas(item.id).subscribe({
        next: notas => {
          this.notasDocente.set(notas);
          const nomina: EstudianteNominaOmr[] = notas.map(n => ({
            codigoEstudiante: n.codigoEstudiante,
            nombreCompleto: n.estudianteNombreCompleto,
            letraVariante: '',
            yaCalificado: n.notaSobre60 !== null && n.notaSobre60 !== undefined,
            esReprogramado: !!n.esReprogramado,
            notaSobre60: n.notaSobre60 ?? undefined,
            notaSobre100: n.notaSobre100 ?? undefined,
            estadoCalificacion: (n.notaSobre100 ?? 0) >= 51 ? 'APROBADO' : ((n.notaSobre60 !== null && n.notaSobre60 !== undefined) ? 'REPROBADO' : 'SIN_CALIFICACION'),
            fechaExamenReprogramado: n.fechaExamenReprogramado,
            sincronizadoSea: n.sincronizadoSea
          }));
          this.nominaEstudiantesReprogramacion.set(nomina);
          this.cargandoNominaReprogramacion.set(false);
        },
        error: () => {
          this.cargandoNominaReprogramacion.set(false);
        }
      });
    }
  }

  public abrirModalReprogramarNueva(): void {
    if (!this.puedeRegistrarReprogramacion()) return;
    const item = this.evaluacionSeleccionadaNotas() || this.evaluacionSeleccionadaOmr();
    if (!item) return;

    this.estudianteSeleccionadoReprogramar.set(null);
    this.reprogramacionCodigoEstudiante.set('');
    this.reprogramacionFechaExamen.set(new Date().toISOString().substring(0, 10));
    this.reprogramacionNota100.set(null);
    this.reprogramacionNota60.set(null);
    this.reprogramacionMotivo.set('Examen oral tomado por docente tras cancelación de arancel de reprogramación');
    this.reprogramacionComprobante.set('');
    this.reprogramacionObservaciones.set('');
    this.cargandoNominaReprogramacion.set(true);
    this.dialogReprogramarEstudiante.set(true);

    this._omrService.listarEstudiantesNomina(item.id).subscribe({
      next: nomina => {
        this.nominaEstudiantesReprogramacion.set(nomina);
        this.cargandoNominaReprogramacion.set(false);
      },
      error: () => {
        this.cargandoNominaReprogramacion.set(false);
      }
    });
  }

  public seleccionarEstudianteNomina(codigo: string): void {
    const est = this.nominaEstudiantesReprogramacion().find(e => e.codigoEstudiante === codigo);
    if (!est) return;
    this.reprogramacionCodigoEstudiante.set(est.codigoEstudiante);
    this.estudianteSeleccionadoReprogramar.set({
      codigo: est.codigoEstudiante,
      nombre: est.nombreCompleto,
      variante: est.letraVariante,
      nota60: est.notaSobre60,
      nota100: est.notaSobre100,
      esReprogramado: est.esReprogramado,
      fechaExamenReprogramado: est.fechaExamenReprogramado
    });
    if (est.esReprogramado && est.notaSobre100 !== undefined && est.notaSobre100 !== null) {
      this.reprogramacionNota100.set(est.notaSobre100);
      this.reprogramacionNota60.set(est.notaSobre60 ?? null);
      if (est.fechaExamenReprogramado) {
        this.reprogramacionFechaExamen.set(est.fechaExamenReprogramado);
      }
    }
  }

  public cerrarModalReprogramar(): void {
    if (this.guardandoReprogramacion()) return;
    this.dialogReprogramarEstudiante.set(false);
    this.estudianteSeleccionadoReprogramar.set(null);
    this.reprogramacionCodigoEstudiante.set('');
    this.reprogramacionNota100.set(null);
    this.reprogramacionNota60.set(null);
    this.reprogramacionMotivo.set('');
    this.reprogramacionComprobante.set('');
    this.reprogramacionObservaciones.set('');
  }

  public guardarReprogramacion(): void {
    const item = this.evaluacionSeleccionadaNotas()
      || this.evaluacionSeleccionadaOmr()
      || this.evaluacionSeleccionadaNotasDocente();
    const codigo = this.reprogramacionCodigoEstudiante().trim();
    const fecha = this.reprogramacionFechaExamen().trim();
    const nota100 = this.reprogramacionNota100();
    const nota60 = this.reprogramacionNota60();
    const motivo = this.reprogramacionMotivo().trim();

    if (!item) return;
    if (!codigo) {
      this._mostrarToast('Debe seleccionar o indicar el código del estudiante.', 'error');
      return;
    }
    if (!fecha) {
      this._mostrarToast('La fecha del examen reprogramado es obligatoria.', 'error');
      return;
    }
    if (nota100 === null || isNaN(nota100) || nota100 < 0 || nota100 > 100) {
      this._mostrarToast('La nota sobre 100 debe estar entre 0 y 100.', 'error');
      return;
    }
    if (motivo.length < 5) {
      this._mostrarToast('El motivo de la reprogramación debe tener al menos 5 caracteres.', 'error');
      return;
    }

    const payload: ReprogramacionOmrRequest = {
      notaSobre100: Number(nota100),
      notaSobre60: nota60 !== null ? Number(nota60) : Math.round(Number(nota100) * 0.6 * 100) / 100,
      fechaExamenReprogramado: fecha,
      motivo,
      comprobantePago: this.reprogramacionComprobante().trim() || undefined,
      observaciones: this.reprogramacionObservaciones().trim() || undefined
    };

    this.guardandoReprogramacion.set(true);

    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA') {
      this._sinCartillaService.registrarReprogramacion(item.id, codigo, payload).subscribe({
        next: calificacion => {
          this.guardandoReprogramacion.set(false);
          this.cerrarModalReprogramar();
          this._mostrarToast(`Calificación por reprogramación registrada correctamente para ${codigo} (${calificacion.notaSobre100}/100 - ${calificacion.notaSobre60}/60).`);

          // Actualizar notasDocente
          this.notasDocente.update(notas => {
            const index = notas.findIndex(n => n.codigoEstudiante === codigo);
            if (index >= 0) {
              return notas.map((n, i) => i === index ? calificacion : n);
            } else {
              return [...notas, calificacion].sort((a, b) => a.codigoEstudiante.localeCompare(b.codigoEstudiante));
            }
          });
        },
        error: err => {
          this.guardandoReprogramacion.set(false);
          this._mostrarToast(err?.error?.message || err?.error?.error || 'Error al registrar la calificación por reprogramación.', 'error');
        }
      });
      return;
    }

    this._omrService.registrarReprogramacion(item.id, codigo, payload).subscribe({
      next: calificacion => {
        this.guardandoReprogramacion.set(false);
        this.cerrarModalReprogramar();
        this._mostrarToast(`Calificación por reprogramación registrada correctamente para ${codigo} (${calificacion.notaSobre100}/100 - ${calificacion.estadoCalificacion}).`);

        // Actualizar notasOmr si el modal de notas está abierto
        this.notasOmr.update(notas => {
          const index = notas.findIndex(n => n.codigoEstudiante === codigo);
          if (index >= 0) {
            return notas.map((n, i) => i === index ? calificacion : n);
          } else {
            // Estudiante ausente en escaneo original pero ahora calificado
            return [...notas, calificacion].sort((a, b) => a.codigoEstudiante.localeCompare(b.codigoEstudiante));
          }
        });
      },
      error: err => {
        this.guardandoReprogramacion.set(false);
        this._mostrarToast(err?.error?.message || 'Error al registrar la calificación por reprogramación.', 'error');
      }
    });
  }

  public revertirReprogramacion(): void {
    const item = this.evaluacionSeleccionadaNotas()
      || this.evaluacionSeleccionadaOmr()
      || this.evaluacionSeleccionadaNotasDocente();
    const codigo = this.reprogramacionCodigoEstudiante().trim();
    if (!item || !codigo || this.guardandoReprogramacion()) return;

    this.guardandoReprogramacion.set(true);

    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA') {
      this._sinCartillaService.revertirReprogramacion(item.id, codigo).subscribe({
        next: notaActualizada => {
          this.guardandoReprogramacion.set(false);
          this.cerrarModalReprogramar();
          this._mostrarToast(`Reprogramación revertida para el estudiante ${codigo}.`);

          this.notasDocente.update(notas =>
            notas.map(n => n.codigoEstudiante === codigo ? notaActualizada : n)
          );
        },
        error: err => {
          this.guardandoReprogramacion.set(false);
          this._mostrarToast(err?.error?.message || err?.error?.error || 'Error al revertir la reprogramación.', 'error');
        }
      });
      return;
    }

    this._omrService.revertirReprogramacion(item.id, codigo).subscribe({
      next: calificacion => {
        this.guardandoReprogramacion.set(false);
        this.cerrarModalReprogramar();
        this._mostrarToast(`Reprogramación revertida para el estudiante ${codigo}.`);

        this.notasOmr.update(notas =>
          notas.map(n => n.codigoEstudiante === codigo ? calificacion : n)
        );
      },
      error: err => {
        this.guardandoReprogramacion.set(false);
        this._mostrarToast(err?.error?.message || 'Error al revertir la reprogramación.', 'error');
      }
    });
  }

  public editarCodigoOmr(lectura: OmrLecturaResponse, codigo: string): void {
    const actual = this.edicionesOmr()[lectura.pagina] || { codigo: lectura.codigoEstudiante || '' };
    this.edicionesOmr.update(ediciones => ({
      ...ediciones,
      [lectura.pagina]: { ...actual, codigo: codigo.replace(/\D/g, '') }
    }));
  }

  public seleccionarCandidatoOcr(lectura: OmrLecturaResponse, candidato: string): void {
    const codigoLimpio = String(candidato || '').replace(/\D/g, '');
    if (!codigoLimpio) return;
    this.editarCodigoOmr(lectura, codigoLimpio);
    this.recalibrarPaginaOmr(lectura);
  }

  public async recalibrarPaginaOmr(lectura: OmrLecturaResponse): Promise<void> {
    const item = this.evaluacionSeleccionadaOmr();
    const codigo = this.codigoOmr(lectura).trim();
    if (!item || !codigo || this.recalibrandoOmr()[lectura.pagina]) return;

    const confirmar = await this._feedback.confirmar(
      `El código ${codigo} se cotejará con la nómina oficial del grupo ${item.grupo}. ¿Confirmar y recalibrar esta página?`,
      'Recalibrar página OMR',
      'warning',
      'Recalibrar'
    );
    if (!confirmar) return;

    this.recalibrandoOmr.update(paginas => ({ ...paginas, [lectura.pagina]: true }));
    this._omrService.ajustarCalificacion(item.id, {
      pagina: lectura.pagina,
      codigoAnterior: lectura.codigoEstudiante || null,
      codigoEstudiante: codigo,
      respuestas: this.respuestasOmrParaGuardar(lectura),
      ajusteManual: this.tieneAjusteManualOmr(lectura),
      respuestasOriginales: this.respuestasOriginalesOmr(lectura)
    }).subscribe({
      next: calificacion => {
        this.resultadoCalificacionOmr.update(resultado => {
          if (!resultado) return resultado;
          return {
            ...resultado,
            resultados: (resultado.resultados || []).map(actual => actual.pagina === lectura.pagina
              ? {
                  ...actual,
                  codigoEstudiante: calificacion.codigoEstudiante,
                  codigoValidado: true,
                  letraVariante: calificacion.letraVariante,
                  estudianteNombre: calificacion.estudianteNombreCompleto,
                  estado: 'CALIFICADO',
                  totalReactivos: calificacion.totalReactivos,
                  aciertos: calificacion.aciertos,
                  fallos: calificacion.fallos,
                  blancos: calificacion.blancos,
                  doblesMarcas: calificacion.doblesMarcas,
                  notaSobre60: calificacion.notaSobre60,
                  notaSobre100: calificacion.notaSobre100,
                  estadoCalificacion: calificacion.estadoCalificacion,
                  detalles: calificacion.detalles || actual.detalles
                }
              : actual)
          };
        });
        this.recalibrandoOmr.update(paginas => ({ ...paginas, [lectura.pagina]: false }));
        this.mensajeCalificacionOmr.set(`Código ${codigo} confirmado en la nómina del grupo y variante TIPO ${calificacion.letraVariante}. Página recalibrada.`);
        this.errorCalificacionOmr.set(false);
      },
      error: err => {
        this.recalibrandoOmr.update(paginas => ({ ...paginas, [lectura.pagina]: false }));
        this.errorCalificacionOmr.set(true);
        this.mensajeCalificacionOmr.set(err?.error?.message || 'El código no pertenece a la nómina oficial de este grupo.');
      }
    });
  }

  private respuestasOmrParaGuardar(lectura: OmrLecturaResponse): Record<string, string> {
    const respuestas: Record<string, string> = {};
    for (const pregunta of this.preguntasOmr(lectura)) {
      respuestas[String(pregunta)] = this.respuestaOmr(lectura, pregunta);
    }
    return respuestas;
  }

  private respuestasOriginalesOmr(lectura: OmrLecturaResponse): Record<string, string> {
    const respuestas: Record<string, string> = {};
    for (const pregunta of this.preguntasOmr(lectura)) {
      respuestas[String(pregunta)] = this.respuestaOriginalOmr(lectura, pregunta);
    }
    return respuestas;
  }

  public todasPaginasCalificadas(resultado: OmrJobResponse): boolean {
    const paginas = resultado.resultados || [];
    return resultado.estado === 'COMPLETADO'
      && paginas.length > 0
      && paginas.every(pagina => !!this.codigoOmr(pagina) && pagina.codigoValidado === true && !!pagina.grilla);
  }

  public confirmarCalificacion(resultado: OmrJobResponse): void {
    const item = this.evaluacionSeleccionadaOmr();
    if (!item || !this.todasPaginasCalificadas(resultado) || this.guardandoCalificacionOmr()) return;

    const paginas = resultado.resultados || [];
    const ajustes: AjustarCalificacionOmrRequest[] = paginas.map(pagina => ({
      pagina: pagina.pagina,
      codigoAnterior: pagina.codigoEstudiante || null,
      codigoEstudiante: this.codigoOmr(pagina),
      respuestas: this.respuestasOmrParaGuardar(pagina),
      ajusteManual: this.tieneAjusteManualOmr(pagina),
      respuestasOriginales: this.respuestasOriginalesOmr(pagina),
      examenAnulado: pagina.estadoCalificacion === 'ANULADO'
    }));
    this.guardandoCalificacionOmr.set(true);
    forkJoin(ajustes.map(ajuste => this._omrService.ajustarCalificacion(item.id, ajuste))).subscribe({
      next: () => {
        if (item.etapa === 'Calificado' || item.etapa === 'Confirmado') {
          this._omrService.recalificarEvaluacion(item.id, {
            motivo: 'Re-escaneo OMR: nuevo lote escaneado procesado y calificaciones actualizadas'
          }).subscribe({
            next: () => {
              this.guardandoCalificacionOmr.set(false);
              this.dialogCalificacionOmr.set(false);
              this.evaluacionSeleccionadaOmr.set(null);
              this._mostrarToast(`${item.codigo}: calificaciones actualizadas por re-escaneo OMR con éxito.`);
              this._cargarEvaluaciones();
            },
            error: () => {
              this.guardandoCalificacionOmr.set(false);
              this.dialogCalificacionOmr.set(false);
              this.evaluacionSeleccionadaOmr.set(null);
              this._mostrarToast(`${item.codigo}: cartillas ajustadas y guardadas.`);
              this._cargarEvaluaciones();
            }
          });
        } else {
          this._transicionarACalificado(item);
        }
      },
      error: err => {
        this.guardandoCalificacionOmr.set(false);
        this.errorCalificacionOmr.set(true);
        this.mensajeCalificacionOmr.set(err?.error?.message || 'No se pudieron guardar los ajustes de código y respuestas. Verifique que el código pertenezca a la nómina oficial.');
      }
    });
  }

  private _transicionarACalificado(item: EvaluacionItemUI): void {
    this._rolService.transicionarEstado(item.id, {
      nuevoEstado: 'CALIFICADO'
    }).subscribe({
      next: rolActualizado => {
        const actualizado = this._mapearRolResponseA_UI(rolActualizado);
        this.evaluaciones.update(items => items.map(actual => actual.id === item.id ? actualizado : actual));
        this.guardandoCalificacionOmr.set(false);
        this.dialogCalificacionOmr.set(false);
        this.evaluacionSeleccionadaOmr.set(null);
        this._mostrarToast(`${item.codigo}: resultados confirmados y evaluación pasada a Calificado.`);
      },
      error: err => {
        this.guardandoCalificacionOmr.set(false);
        this.errorCalificacionOmr.set(true);
        this.mensajeCalificacionOmr.set(err?.error?.message || 'Los resultados se guardaron, pero no se pudo pasar la evaluación a Calificado.');
      }
    });
  }

  public abrirNotasOmr(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarNotas(item)) return;
    this.cerrarEscaneadoOmr();
    this.evaluacionSeleccionadaNotas.set(item);
    this.notasOmr.set([]);
    this.cargandoNotasOmr.set(true);
    this.dialogNotasOmr.set(true);
    this._omrService.listarCalificaciones(item.id).subscribe({
      next: notas => {
        if (this.evaluacionSeleccionadaNotas()?.id !== item.id) return;
        this.notasOmr.set(notas);
        this.cargandoNotasOmr.set(false);
        const primerEscaneado = this.escaneadosNotasOmr()[0];
        if (primerEscaneado) {
          this.verEscaneadoOmr(primerEscaneado.id);
        }
      },
      error: () => {
        this.cargandoNotasOmr.set(false);
        this._mostrarToast('No se pudieron consultar las notas OMR guardadas.', 'error');
      }
    });
  }

  public cerrarNotasOmr(): void {
    this.cerrarEscaneadoOmr();
    this.dialogNotasOmr.set(false);
    this.evaluacionSeleccionadaNotas.set(null);
    this.notasOmr.set([]);
  }

  public reEscanearDesdeNotas(): void {
    const item = this.evaluacionSeleccionadaNotas();
    if (!item) return;
    this.cerrarNotasOmr();
    this.abrirCalificacionOmr(item);
  }

  public verEscaneadoOmr(calificacionId: number): void {
    const item = this.evaluacionSeleccionadaNotas();
    if (!item || !this.escaneadosNotasOmr().some(archivo => archivo.id === calificacionId)) return;
    this.cerrarEscaneadoOmr();
    this.escaneadoOmrSeleccionado.set(calificacionId);
    this.cargandoEscaneadoOmr.set(true);
    this._consultaEscaneadoOmr = this._omrService.obtenerEscaneado(item.id, calificacionId).subscribe({
      next: archivo => {
        this.cargandoEscaneadoOmr.set(false);
        if (!['application/pdf', 'image/png', 'image/jpeg'].includes(archivo.type)) {
          this.errorEscaneadoOmr.set('El formato del escaneado no permite previsualización.');
          return;
        }
        const url = URL.createObjectURL(archivo);
        this.previewEscaneadoGuardado.set({ url, segura: this._sanitizer.bypassSecurityTrustResourceUrl(url), pdf: archivo.type === 'application/pdf' });
      },
      error: error => {
        this.cargandoEscaneadoOmr.set(false);
        this.errorEscaneadoOmr.set(error.status === 404
          ? 'El escaneado asociado ya no está disponible en el servidor.'
          : 'No se pudo abrir el escaneado. Verifica tu acceso e intenta nuevamente.');
      }
    });
  }

  public cerrarEscaneadoOmr(): void {
    this._consultaEscaneadoOmr?.unsubscribe();
    this._consultaEscaneadoOmr = undefined;
    const preview = this.previewEscaneadoGuardado();
    if (preview) URL.revokeObjectURL(preview.url);
    this.previewEscaneadoGuardado.set(null);
    this.escaneadoOmrSeleccionado.set(null);
    this.cargandoEscaneadoOmr.set(false);
    this.errorEscaneadoOmr.set(null);
  }

  public ngOnDestroy(): void {
    this._detenerProgresoCalificacionOmr();
    this.cerrarEscaneadoOmr();
  }

  public abrirNotasDocente(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarNotasDocente(item)) return;
    this.evaluacionSeleccionadaNotasDocente.set(item);
    this.notasDocente.set([]);
    this.cargandoNotasDocente.set(true);
    this.dialogNotasDocente.set(true);
    this._sinCartillaService.listarNotas(item.id).subscribe({
      next: notas => {
        this.notasDocente.set(notas);
        this.cargandoNotasDocente.set(false);
      },
      error: err => {
        this.cargandoNotasDocente.set(false);
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo consultar la nómina oficial y sus notas.', 'error');
      }
    });
  }

  public cerrarNotasDocente(): void {
    if (this.guardandoNotasDocente()) return;
    this.dialogNotasDocente.set(false);
    this.evaluacionSeleccionadaNotasDocente.set(null);
    this.notasDocente.set([]);
  }

  public editarNotaDocente(codigoEstudiante: string, valor: string): void {
    const nota = valor === '' ? null : Number(valor);
    this.notasDocente.update(notas => notas.map(actual => actual.codigoEstudiante === codigoEstudiante
      ? { ...actual, notaSobre60: Number.isFinite(nota) ? nota : null, notaSobre100: Number.isFinite(nota) ? Number(((nota! * 100) / 60).toFixed(2)) : null }
      : actual));
  }

  public notasDocenteConCarga(): number {
    return this.notasDocente().filter(nota => nota.notaSobre60 !== null && nota.notaSobre60 !== undefined).length;
  }

  public notasDocenteCompletas(): boolean {
    const notas = this.notasDocente();
    return notas.length > 0 && notas.every(nota => nota.notaSobre60 !== null
      && nota.notaSobre60 !== undefined
      && Number.isFinite(Number(nota.notaSobre60))
      && Number(nota.notaSobre60) >= 0
      && Number(nota.notaSobre60) <= 60);
  }

  public guardarNotasDocente(): void {
    const item = this.evaluacionSeleccionadaNotasDocente();
    if (!item || !this.puedeEditarNotasDocente(item) || !this.notasDocenteCompletas() || this.guardandoNotasDocente()) return;
    this.guardandoNotasDocente.set(true);
    const notas = this.notasDocente().map(nota => ({
      codigoEstudiante: nota.codigoEstudiante,
      notaSobre60: Number(nota.notaSobre60)
    }));
    this._sinCartillaService.guardarNotas(item.id, notas).subscribe({
      next: guardadas => {
        this.notasDocente.set(guardadas);
        this.guardandoNotasDocente.set(false);
        const actualizado = { ...item, etapa: 'Calificado' as EtapaEvaluacion, estado: 'CALIFICADO' as const };
        this.evaluaciones.update(items => items.map(actual => actual.id === item.id ? actualizado : actual));
        this.evaluacionSeleccionadaNotasDocente.set(actualizado);
        this._mostrarToast(`${item.codigo}: notas guardadas y evaluación pasada a Calificado.`);
      },
      error: err => {
        this.guardandoNotasDocente.set(false);
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudieron guardar las notas del docente.', 'error');
      }
    });
  }

  public imprimirReporteNotasDocente(): void {
    const item = this.evaluacionSeleccionadaNotasDocente();
    if (!item || !this.notasDocenteCompletas()) {
      this._mostrarToast('Complete todas las notas antes de imprimir el reporte.', 'error');
      return;
    }
    this._sinCartillaService.descargarReporteNotasPdf(item.id).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank');
        if (!win) {
          const a = document.createElement('a');
          a.href = url;
          a.download = `Planilla_Notas_${item.codigo}_${item.grupo}.pdf`;
          a.click();
        }
        this._mostrarToast('Planilla oficial generada con formato institucional, firma y sello.');
      },
      error: err => {
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo generar la planilla PDF oficial.', 'error');
      }
    });
  }

  // =========================================================================
  // INTEGRACIÓN Y SINCRONIZACIÓN DE NOTAS CON SEA (SISA)
  // =========================================================================

  public puedeSincronizarNotasSea(item: EvaluacionItemUI): boolean {
    if (!item?.id) return false;
    const esEstadoFinal = item.etapa === 'Calificado' || item.etapa === 'Confirmado' ||
                          item.estado === 'CALIFICADO' || item.estado === 'CONFIRMADO';
    const tienePermiso = this.esResponsableEvaluaciones() || this.esAdministradorSistema();
    return Boolean(esEstadoFinal && tienePermiso);
  }

  public abrirModalSincronizarSea(item: EvaluacionItemUI): void {
    if (!this.puedeSincronizarNotasSea(item)) return;
    this.evaluacionParaSincronizar.set(item);
    this.reporteSincronizacion.set(null);
    this.cargandoSincronizacion.set(true);
    this.dialogSincronizarSea.set(true);

    this._sincronizacionSeaService.obtenerVistaPrevia(item.id).subscribe({
      next: (reporte) => {
        this.reporteSincronizacion.set(reporte);
        this.cargandoSincronizacion.set(false);
      },
      error: (err) => {
        this.cargandoSincronizacion.set(false);
        this._mostrarToast(
          err?.error?.message || err?.error?.error || 'Error al obtener la vista previa de calificaciones para el SEA.',
          'error'
        );
      }
    });
  }

  public cerrarModalSincronizarSea(): void {
    if (this.enviandoSincronizacion()) return;
    this.dialogSincronizarSea.set(false);
    this.evaluacionParaSincronizar.set(null);
    this.reporteSincronizacion.set(null);
  }

  public ejecutarSincronizacionSea(): void {
    const item = this.evaluacionParaSincronizar();
    if (!item || this.enviandoSincronizacion() || !this.reporteSincronizacion()) return;

    this.enviandoSincronizacion.set(true);
    this._sincronizacionSeaService.sincronizarNotas(item.id).subscribe({
      next: (resultado) => {
        this.enviandoSincronizacion.set(false);
        this.reporteSincronizacion.set(resultado);

        const exito = (resultado.totalFallidos ?? 0) === 0 && (resultado.totalExitosos ?? 0) > 0;

        // Actualizar item reactivo en la lista principal
        this.evaluaciones.update(lista => lista.map(e => e.id === item.id ? {
          ...e,
          sincronizadoSea: exito,
          fechaSincronizacionSea: resultado.fechaSincronizacion,
          sincronizadoSeaPor: resultado.sincronizadoPor,
          sincronizacionSeaResultado: exito ? 'OK' : 'PARCIAL'
        } : e));

        if (exito) {
          this._mostrarToast(
            `¡Calificaciones registradas exitosamente en el SEA! (${resultado.totalExitosos}/${resultado.totalEstudiantes} estudiantes).`
          );
        } else {
          this._mostrarToast(
            `Sincronización finalizada con observaciones: ${resultado.totalExitosos} registrados, ${resultado.totalFallidos} pendientes.`,
            'info'
          );
        }
      },
      error: (err) => {
        this.enviandoSincronizacion.set(false);
        this._mostrarToast(
          err?.error?.message || err?.error?.error || 'No se pudo completar el registro de notas en el SEA.',
          'error'
        );
      }
    });
  }

  private escapeHtml(valor: string): string {
    return String(valor ?? '').replace(/[&<>'"]/g, caracter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[caracter] || caracter));
  }

  public abrirSalaVirtualDesdeLista(item: EvaluacionItemUI): void {
    if (item.modalidad !== 'VIRTUAL' || this.consultandoSalaVirtual()) return;
    this.consultandoSalaVirtual.set(true);
    this.evaluacionSeleccionadaSala.set(item);
    this._http.get<SalaVirtualOperacion>(`/api/examenes-virtuales/roles/${item.id}/sala`).subscribe({
      next: sala => {
        this.consultandoSalaVirtual.set(false);
        this.salaVirtualCreada.set(sala);
        this.salaVirtualExistente.set(true);
        this.accesosVirtuales.set([]);
        const tokenGuardado = sala.tokenGrupo || this._recuperarTokenSala(sala.id);
        this.tokenGrupoVirtual.set(tokenGuardado);
        if (tokenGuardado) {
          this._guardarTokenSala(sala.id, tokenGuardado);
        }
        this.dialogSalaVirtual.set(true);
      },
      error: err => {
        this.consultandoSalaVirtual.set(false);
        if (err?.status === 404 && (item.etapa === 'Validado' || item.etapa === 'Programado')) {
          this._mostrarToast('El examen está validado pero aún no tiene sala virtual. Abriendo generador...', 'info');
          this.abrirModalParametrizacion(item);
          return;
        }
        this._mostrarToast(
          err?.error?.message || err?.error?.error || 'Este examen todavía no tiene una sala virtual preparada.',
          'error'
        );
      }
    });
  }

  public cerrarSalaVirtual(): void {
    this.dialogSalaVirtual.set(false);
  }

  public cerrarSalaVirtualOperativa(): void {
    const sala = this.salaVirtualCreada();
    if (!sala || this.creandoSalaVirtual()) return;
    this.creandoSalaVirtual.set(true);
    this._http.post<SalaVirtualOperacion>(`/api/examenes-virtuales/salas/${sala.id}/cerrar`, {}).subscribe({
      next: actualizada => {
        this.salaVirtualCreada.set(actualizada);
        this.creandoSalaVirtual.set(false);
        this._mostrarToast('Sala virtual cerrada y calificada exitosamente.');
        this._cargarEvaluaciones();
      },
      error: err => {
        this.creandoSalaVirtual.set(false);
        this._mostrarToast(err?.error?.message || 'No se pudo cerrar la sala virtual.', 'error');
      }
    });
  }

  public exportarResultadosVirtualesExcel(): void {
    const resultados = this.resultadosVirtuales();
    if (!resultados.length) return;
    const evaluacion = this.evaluacionSeleccionadaResultados();
    const codigoMateria = evaluacion?.codigo || 'EXAMEN_VIRTUAL';

    const data: any[][] = [
      ['COD_EST', 'ESTUDIANTE', 'VAR', 'ACIERTOS', 'NOTA/30', 'NOTA/100', 'ESTADO', 'FECHA_ENVIO']
    ];

    resultados.forEach(r => {
      data.push([
        r.codigoEstudiante,
        r.nombreEstudiante,
        r.letraVariante || '—',
        r.aciertos ?? 0,
        r.notaSobre30 ? Number(r.notaSobre30) : 0,
        r.notaSobre100 ? Number(r.notaSobre100) : 0,
        r.estado,
        r.enviadoEn || '—'
      ]);
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 35 },
      { wch: 6 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 22 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Resultados');
    XLSX.writeFile(wb, `NOTAS_VIRTUAL_${codigoMateria}_${evaluacion?.grupo || 'G1'}.xlsx`);
    this._mostrarToast('Reporte Excel descargado correctamente.');
  }

  public abrirResultadosVirtuales(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarResultadosVirtuales(item)) return;
    this.evaluacionSeleccionadaResultados.set(item);
    this.resultadosVirtuales.set([]);
    this.cargandoResultadosVirtuales.set(true);
    this.dialogResultadosVirtuales.set(true);
    this._http.get<ResultadoVirtual[]>(`/api/examenes-virtuales/roles/${item.id}/resultados`).subscribe({
      next: resultados => {
        this.resultadosVirtuales.set(resultados || []);
        this.cargandoResultadosVirtuales.set(false);
      },
      error: err => {
        this.cargandoResultadosVirtuales.set(false);
        this._mostrarToast(err?.error?.message || 'No se pudieron consultar los resultados virtuales.', 'error');
      }
    });
  }

  public cerrarResultadosVirtuales(): void {
    this.dialogResultadosVirtuales.set(false);
    this.evaluacionSeleccionadaResultados.set(null);
    this.resultadosVirtuales.set([]);
  }

  public cerrarModalValidar(): void {
    this.evaluacionSeleccionadaParaValidar.set(null);
  }

  private _puedeGenerarDirectoConAutoHerencia(item: EvaluacionItemUI): boolean {
    return !!item?.puedeAutoHeredarFinal && item.etapa === 'Programado';
  }

  public validacionPorBancoBloqueada(item: EvaluacionItemUI, pasoKey: EtapaEvaluacion): boolean {
    return item.etapa === 'Programado' && pasoKey === 'Validado';
  }

  public confirmarValidacionDocente(): void {
    const item = this.evaluacionSeleccionadaParaValidar();
    if (!item || item.modalidad !== 'PRESENCIAL_CARTILLA') return;

    this._mostrarToast('El estado Validado se asigna automáticamente cuando el docente carga y se valida el banco de preguntas.', 'warning');
    this.cerrarModalValidar();
  }

  public abrirModalParametrizacion(item: EvaluacionItemUI): void {
    this.evaluacionSeleccionadaParaParametrizar.set(item);
    this.codigosSeleccionadosSegundaInstancia.set(new Set());
    this.codigosYaGeneradosSegundaInstancia.set(new Set());
    this.soloHabilitadosSegundaInstancia.set(false);
    if (this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA' && item.etapa !== 'Validado') {
      this._cartillasOmr.obtenerPreparacion(item.id).pipe(catchError(() => of(null))).subscribe(prep => {
        const generados = new Set<string>(
          (prep?.estudiantes || [])
            .filter(c => Boolean(c.cuadernilloPdfPath) || (c.letraVariante && c.letraVariante !== 'SIN_VARIANTE'))
            .map(c => String(c.codigoEstudiante || '').trim())
            .filter(Boolean)
        );
        this.codigosYaGeneradosSegundaInstancia.set(generados);
        if (this.estudiantesInscritos().length > 0) {
          this.seleccionarTodosPendientesSegundaInstancia();
        }
      });
    }
    this.bancoSeleccionado.set(null);
    this.errorGeneracionTypst.set(null);
    this.resultadoGeneracionTypst.set(null);
    this.jobIdGeneracionTypst.set(null);
    this.generacionVirtualActual.set(item.modalidad === 'VIRTUAL');
    this.grupoSEAActualParaGenerar = null;
    this.estudiantesInscritos.set([]);
    this.cargandoEstudiantesInscritos.set(true);
    this.errorEstudiantesInscritos.set(null);
    this.ratioEstudiantesPorVariante.set(
      this._configuracionEvaluaciones.configuracion().ratioEstudiantesPorVariante
    );

    // La nómina siempre proviene de SEA. Se resuelve el grupo para todas las
    // modalidades, porque los roles antiguos pueden conservar un groupId
    // vacío o desactualizado, especialmente cuando existen varios TA-01.
    const groupId$ = this._resolverGrupoSEA(item);
    groupId$.pipe(
      tap(groupId => this.grupoSEAActualParaGenerar = groupId || null),
      switchMap(groupId => groupId
        ? this._studentService.getEstudiantesPorMateriaYGrupo(item.codigo, item.grupo, groupId)
        : throwError(() => new Error('No se encontró el grupo oficial en SEA para esta evaluación')))
    ).subscribe({
      next: estudiantes => {
        this.estudiantesInscritos.set(estudiantes);
        this.cargandoEstudiantesInscritos.set(false);
        this.errorEstudiantesInscritos.set(estudiantes.length ? null : 'No se encontraron estudiantes inscritos para este grupo');
        if (this.resolverClaveParcial(item.tipo) === '2DA_INSTANCIA') {
          this.seleccionarTodosPendientesSegundaInstancia();
        }
      },
      error: err => {
        this.estudiantesInscritos.set([]);
        this.cargandoEstudiantesInscritos.set(false);
        this.errorEstudiantesInscritos.set(err?.message || 'No se pudo consultar la nómina oficial del grupo');
      }
    });

    // Cargar el banco de preguntas desde el backend (o heredar el del Examen Final si aplica)
    const cargarBanco$ = (!this.bancoPreguntasCargado(item) && item.puedeAutoHeredarFinal)
      ? this._bancoService.reutilizarBancoFinal(item.id).pipe(
          switchMap(res => {
            if (!res?.exito) {
              return throwError(() => new Error(res?.erroresValidacion?.join(' · ') || res?.mensaje || 'No se pudo heredar el banco del Examen Final.'));
            }
            this.estadoBancos.update(mapa => ({ ...mapa, [item.id]: true }));
            this.evaluaciones.update(lista => lista.map(ev => ev.id === item.id
              ? {
                  ...ev,
                  etapa: 'Validado',
                  bancoPreguntasCargado: true,
                  estadoVerificacion: ev.requiereVerificacion ? 'VERIFICADO' : ev.estadoVerificacion,
                  puedeAutoHeredarFinal: false,
                  origenBancoSegundaInstancia: 'FINAL_HEREDADO'
                }
              : ev));
            return this._bancoService.obtenerPorRol(item.id);
          })
        )
      : this._bancoService.obtenerPorRol(item.id);

    cargarBanco$.subscribe({
      next: banco => {
        this.bancoSeleccionado.set(banco);
      },
      error: err => {
        this.bancoSeleccionado.set(null);
        this._mostrarToast(err?.error?.message || err?.message || 'No se encontró un banco de preguntas validado para este rol de examen en el servidor.', 'error');
      }
    });

    this.archivoExcelNombre.set(`BANCO_${item.codigo.replace('-', '')}_FINAL_2026.xlsx`);
  }

  private _resolverGrupoSEA(item: EvaluacionItemUI): Observable<string | undefined> {
    const carrera = this.carreras().find(c =>
      c.careerCode?.trim().toLowerCase() === item.careerCode?.trim().toLowerCase()
    );
    const carrera$ = carrera
      ? of(carrera)
      : this._gateway.getCareers(item.sedeCode || '').pipe(
          map(carreras => carreras.find(c =>
            c.careerCode?.trim().toLowerCase() === item.careerCode?.trim().toLowerCase()
          )),
          catchError(() => of(undefined))
        );
    const syllabusCourseId$ = item.seaSyllabusCourseId
      ? of(item.seaSyllabusCourseId)
      : carrera$.pipe(
          switchMap(carreraEncontrada => carreraEncontrada
            ? this._gateway.getCourses(item.sedeCode || '', carreraEncontrada.careerId)
            : of([] as Course[])),
          map(cursos => cursos.find(curso =>
            curso.courseCode?.trim().toLowerCase() === item.codigo?.trim().toLowerCase()
          )?.syllabusCourseId)
        );

    return syllabusCourseId$.pipe(
      switchMap(syllabusCourseId => this._gateway.getGroups('2-2026', undefined, undefined, syllabusCourseId)),
      map(grupos => {
        const delMismoCodigo = (grupos || []).filter(grupo =>
          grupo.code?.trim().toLowerCase() === item.grupo?.trim().toLowerCase()
        );
        const porIdPersistido = delMismoCodigo.find(grupo => grupo.groupId === item.seaGroupId);
        const delMismoDocente = item.docenteCI
          ? delMismoCodigo.find(grupo => grupo.teacherIdentityNumber?.trim() === item.docenteCI.trim())
          : undefined;
        return (porIdPersistido || delMismoDocente || delMismoCodigo[0])?.groupId || item.seaGroupId;
      }),
      catchError(() => of(item.seaGroupId || undefined))
    );
  }

  public cerrarModalParametrizacion(): void {
    this.evaluacionSeleccionadaParaParametrizar.set(null);
  }

  public getLetraVarianteParaIndice(idx: number): string {
    const numVariantes = this.variantesCalculadas();
    const letras = this.generarEtiquetasVariantes(numVariantes);
    return letras[idx % numVariantes];
  }

  private generarEtiquetasVariantes(cantidad: number): string[] {
    return Array.from({ length: Math.max(1, cantidad) }, (_, indice) => {
      let valor = indice;
      let etiqueta = '';
      do {
        etiqueta = String.fromCharCode(65 + (valor % 26)) + etiqueta;
        valor = Math.floor(valor / 26) - 1;
      } while (valor >= 0);
      return etiqueta;
    });
  }

  public ejecutarGeneracionVariantes(): void {
    const item = this.evaluacionSeleccionadaParaParametrizar();
    if (!item) return;

    const banco = this.bancoSeleccionado();
    if (!banco) {
      this._mostrarToast('No hay un banco de preguntas validado cargado en el servidor para generar.', 'error');
      return;
    }

    const cantVariantes = this.variantesCalculadas();
    const estudiantes = this.estudiantesInscritos();
    const variantes = this.generarEtiquetasVariantes(cantVariantes);
    const esVirtual = item.modalidad === 'VIRTUAL';


    if (this.cargandoEstudiantesInscritos()) {
      this._mostrarToast('Espera a que termine la consulta de estudiantes inscritos antes de continuar.', 'info');
      return;
    }

    if (estudiantes.length === 0) {
      this._mostrarToast(`No se puede ${esVirtual ? 'preparar el examen virtual' : 'generar el examen'} porque no hay estudiantes inscritos para este grupo. Verifica la asignatura, el grupo y el docente.`, 'error');
      return;
    }

    if (this.esSegundaInstanciaParametrizacion() && this.codigosSeleccionadosSegundaInstancia().size === 0) {
      this._mostrarToast('Seleccioná al menos un estudiante para generar la 2da Instancia.', 'error');
      return;
    }

    const jobId = crypto.randomUUID();
    const request: GeneracionTypstRequest = {
      jobId,
      rolExamenId: item.id,
      bancoPreguntasId: banco.id,
      seaGroupId: this.grupoSEAActualParaGenerar || item.seaGroupId,
      variantes,
      ratioEstudiantesPorVariante: this.ratioEstudiantesPorVariante(),
      soloVirtual: esVirtual,
      ...(this.esSegundaInstanciaParametrizacion()
        ? { codigosEstudiantes: Array.from(this.codigosSeleccionadosSegundaInstancia()) }
        : {})
    };

    this.generandoTypst.set(true);
    this.errorGeneracionTypst.set(null);
    this.resultadoGeneracionTypst.set(null);
    this.jobIdGeneracionTypst.set(jobId);

    this.cerrarModalParametrizacion();
    this.dialogQueueWorker.set(true);
    this.queueJobCompleted.set(false);
    this.queueProgress.set(15);
    this.queuePasoActual.set('Encolando tarea en RabbitMQ...');
    const configuracionActual = this.configuracionParcialActual();
    this.queueLogs.set([
      `[${new Date().toLocaleTimeString()}] ⏳ Solicitud #${jobId} encolada`,
      `[${new Date().toLocaleTimeString()}] ${esVirtual ? `🖥️ Preparación web: ${configuracionActual.totalPreguntas} preguntas, sin PDF ni cartilla` : `📄 Configuración oficial: ${configuracionActual.totalPreguntas} preguntas (${configuracionActual.facil} fáciles, ${configuracionActual.medio} medias, ${configuracionActual.dificil} difíciles), ${configuracionActual.formatoHoja}, ${configuracionActual.tipoLetra} ${configuracionActual.tamanoLetraPt} pt`}`,
      `[${new Date().toLocaleTimeString()}] 👥 Alumnos inscritos: ${estudiantes.length}, Variantes: ${variantes.join(', ')}`
    ]);

    this._generacionTypst.solicitarGeneracion(request).subscribe({
      next: accepted => {
        // El backend devuelve el identificador efectivo del job. Usarlo para
        // el polling mantiene la correlación aunque el cliente sea antiguo o
        // el backend deba generar el identificador por compatibilidad.
        const pollingJobId = accepted?.jobId || jobId;
        this.jobIdGeneracionTypst.set(pollingJobId);
        this.queueLogs.update(logs => [
          ...logs,
          `[${new Date().toLocaleTimeString()}] ✅ Solicitud aceptada por el backend. Esperando worker...`
        ]);

        this._generacionTypst.esperarResultado(pollingJobId).subscribe({
          next: resultado => {
            this.resultadoGeneracionTypst.set(resultado);

            if (String(resultado.estado || '').startsWith('ERROR')) {
              this.generandoTypst.set(false);
              this.errorGeneracionTypst.set(resultado.mensaje || 'Error desconocido en generación.');
              this.queueProgress.set(100);
              this.queuePasoActual.set(esVirtual ? 'Error al preparar el examen virtual' : 'Error al generar el examen PDF');
              this.queueLogs.update(logs => [
                ...logs,
                `[${new Date().toLocaleTimeString()}] ❌ Error: ${resultado.mensaje}`
              ]);
              this._mostrarToast(resultado.mensaje || 'Error en generación.', 'error');
              return;
            }

            if (resultado.estado === 'COMPLETADO') {
              this.generandoTypst.set(false);
              this.queueProgress.set(100);
              this.queuePasoActual.set(esVirtual ? '¡Variantes virtuales preparadas!' : '¡Examen PDF generado exitosamente!');
              this.queueJobCompleted.set(true);
              this.queueLogs.update(logs => [
                ...logs,
                `[${new Date().toLocaleTimeString()}] ✅ ${resultado.variantes.length} variantes generadas`,
                `[${new Date().toLocaleTimeString()}] ✅ ${esVirtual ? 'Asignaciones estudiante-variante listas' : `${resultado.mapeos.length} cuadernillos listos`}`
              ]);

              item.etapa = 'Generado';
              item.estado = 'GENERADO';
              item.variantesGeneradas = cantVariantes;
              item.estudiantesInscritosCount = estudiantes.length;
              this.evaluaciones.update(items => [...items]);
              if (esVirtual) {
                this.queuePasoActual.set('Creando sala y tokens individuales...');
                this.queueProgress.set(100);
                this.crearSalaVirtual(item);
              } else {
                this._mostrarToast(`${item.codigo}: Examen PDF generado exitosamente.`);
                this.dialogQueueWorker.set(false);
              }
            }
          },
          error: err => {
            this.generandoTypst.set(false);
            const msg = err?.error?.message || err?.error?.error || err?.message || 'No se pudo obtener el resultado de generación.';
            this.errorGeneracionTypst.set(msg);
            this.queueProgress.set(100);
            this.queuePasoActual.set('Error consultando resultado');
            this.queueLogs.update(logs => [...logs, `[${new Date().toLocaleTimeString()}] ❌ ${msg}`]);
            this._mostrarToast(msg, 'error');
          }
        });
      },
      error: err => {
        this.generandoTypst.set(false);
        const msg = err?.error?.message || err?.error?.error || err?.message || 'No se pudo iniciar la generación del examen.';
        this.errorGeneracionTypst.set(msg);
        this.queueProgress.set(100);
        this.queuePasoActual.set('Error al encolar la tarea');
        this.queueLogs.update(logs => [...logs, `[${new Date().toLocaleTimeString()}] ❌ ${msg}`]);
        this._mostrarToast(msg, 'error');
      }
    });
  }

  public esGeneracionVirtualActual(): boolean {
    return this.generacionVirtualActual();
  }

  public cerrarColaGeneracion(): void {
    if (this.generandoTypst() || this.creandoSalaVirtual()) return;
    this.dialogQueueWorker.set(false);
  }

  private crearSalaVirtual(item: EvaluacionItemUI): void {
    this.creandoSalaVirtual.set(true);
    this.evaluacionSeleccionadaSala.set(item);
    this.errorGeneracionTypst.set(null);
    this._http.post<SalaVirtualCreada>('/api/examenes-virtuales/salas', {
      rolExamenId: item.id,
      duracionMinutos: this.duracionExamenVirtualMinutos() || 45,
      graciaIngresoMinutos: 10
    }).subscribe({
      next: creada => {
        this.creandoSalaVirtual.set(false);
        this.salaVirtualCreada.set(creada.sala);
        this.salaVirtualExistente.set(false);
        this.accesosVirtuales.set(creada.accesos || []);
        if (creada.tokenGrupo) {
          this._guardarTokenSala(creada.sala.id, creada.tokenGrupo);
        }
        this.tokenGrupoVirtual.set(creada.tokenGrupo || null);
        this.dialogQueueWorker.set(false);
        this.dialogSalaVirtual.set(true);
        this._mostrarToast(`${item.codigo}: sala virtual preparada con tokens.`);
      },
      error: err => {
        this.creandoSalaVirtual.set(false);
        const mensaje = err?.error?.message || err?.error?.error || 'Las variantes se prepararon, pero no se pudo crear la sala virtual.';
        this.errorGeneracionTypst.set(mensaje);
        this.queuePasoActual.set('Variantes listas; falta crear la sala');
        this.queueLogs.update(logs => [...logs, `[${new Date().toLocaleTimeString()}] ❌ ${mensaje}`]);
        this._mostrarToast(mensaje, 'error');
      }
    });
  }

  public abrirSalaVirtual(): void {
    const sala = this.salaVirtualCreada();
    if (!sala || this.creandoSalaVirtual()) return;
    this.creandoSalaVirtual.set(true);
    this._http.post<SalaVirtualOperacion>(`/api/examenes-virtuales/salas/${sala.id}/abrir`, {}).subscribe({
      next: actualizada => {
        this.salaVirtualCreada.set(actualizada);
        this.creandoSalaVirtual.set(false);
        this._mostrarToast('Sala abierta. Los estudiantes ya pueden ingresar y esperar al docente.');
      },
      error: err => {
        this.creandoSalaVirtual.set(false);
        this._mostrarToast(err?.error?.message || 'No se pudo abrir la sala virtual.', 'error');
      }
    });
  }

  public iniciarSalaVirtual(): void {
    const sala = this.salaVirtualCreada();
    if (!sala || (sala.estado !== 'ABIERTA' && sala.estado !== 'PREPARADA') || this.creandoSalaVirtual()) return;
    this.creandoSalaVirtual.set(true);
    this._http.post<SalaVirtualOperacion>(`/api/examenes-virtuales/salas/${sala.id}/iniciar`, {}).subscribe({
      next: actualizada => {
        this.salaVirtualCreada.set(actualizada);
        this.creandoSalaVirtual.set(false);
        this._mostrarToast('Examen iniciado. Los estudiantes ya pueden resolver sus variantes.');
      },
      error: err => {
        this.creandoSalaVirtual.set(false);
        this._mostrarToast(err?.error?.message || 'No se pudo iniciar el examen virtual.', 'error');
      }
    });
  }

  public restablecerSalaVirtual(): void {
    const sala = this.salaVirtualCreada();
    const motivo = this.motivoRestablecimientoSalaVirtual.trim();
    if (!sala || !['ABIERTA', 'EN_CURSO', 'PAUSADA', 'CERRADA', 'CALIFICADA'].includes(sala.estado)
      || !motivo || this.creandoSalaVirtual()) return;
    this.creandoSalaVirtual.set(true);
    this._http.post<SalaVirtualOperacion>(`/api/examenes-virtuales/salas/${sala.id}/restablecer`, { motivo }).subscribe({
      next: actualizada => {
        this.salaVirtualCreada.set(actualizada);
        this.creandoSalaVirtual.set(false);
        this.dialogRestablecerSalaVirtual.set(false);
        this.motivoRestablecimientoSalaVirtual = '';
        this.accesosVirtuales.set([]);
        const tokenActual = actualizada.tokenGrupo || this._recuperarTokenSala(sala.id);
        this.tokenGrupoVirtual.set(tokenActual);
        if (tokenActual) {
          this._guardarTokenSala(sala.id, tokenActual);
        }
        this.dialogSalaVirtual.set(true);
        this._mostrarToast('Sala restablecida. Las respuestas guardadas se conservaron; inicia nuevamente cuando estén listos.', 'info');
      },
      error: err => {
        this.creandoSalaVirtual.set(false);
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo restablecer la sala virtual.', 'error');
      }
    });
  }

  public tipoRestablecimientoVirtual: 'ratio' | 'incidencia' = 'ratio';

  public ejecutarRestablecimientoVirtual(): void {
    if (this.tipoRestablecimientoVirtual === 'ratio') {
      this.restablecerSalaARatioYValidado();
    } else {
      this.restablecerSalaVirtual();
    }
  }

  public restablecerSalaARatioYValidado(): void {
    const evaluacion = this.obtenerEvaluacionActualParaSala();
    const motivo = this.motivoRestablecimientoSalaVirtual.trim();
    if (!evaluacion || !motivo || this.creandoSalaVirtual()) return;

    this.creandoSalaVirtual.set(true);
    this._rolService.restablecerAValidado(evaluacion.id, { motivo }).subscribe({
      next: rol => {
        this.creandoSalaVirtual.set(false);
        this.dialogRestablecerSalaVirtual.set(false);
        this.dialogSalaVirtual.set(false);
        this.motivoRestablecimientoSalaVirtual = '';
        this.salaVirtualCreada.set(null);
        this.accesosVirtuales.set([]);

        const actualizado = this._mapearRolResponseA_UI(rol);
        this.evaluaciones.update(items => items.map(actual =>
          actual.id === evaluacion.id ? actualizado : actual
        ));

        this._mostrarToast(`${evaluacion.codigo}: Restablecido a Validado. Ahora puedes redefinir el ratio y regenerar.`);
        this.abrirModalParametrizacion(actualizado);
      },
      error: err => {
        this.creandoSalaVirtual.set(false);
        const detalle = err?.error?.message || err?.error?.error || 'No se pudo restablecer la evaluación.';
        this._mostrarToast(detalle, 'error');
      }
    });
  }

  public abrirDialogoRestablecerSalaVirtual(): void {
    const sala = this.salaVirtualCreada();
    if (!sala || !['PREPARADA', 'ABIERTA', 'EN_CURSO', 'PAUSADA', 'CERRADA', 'CALIFICADA'].includes(sala.estado)) {
      this._mostrarToast('La sala todavía no está disponible para restablecer.', 'error');
      return;
    }
    this.motivoRestablecimientoSalaVirtual = '';
    this.tipoRestablecimientoVirtual = 'ratio';
    this.dialogRestablecerSalaVirtual.set(true);
  }

  public cerrarDialogoRestablecerSalaVirtual(): void {
    if (this.creandoSalaVirtual()) return;
    this.dialogRestablecerSalaVirtual.set(false);
    this.motivoRestablecimientoSalaVirtual = '';
  }

  public async emitirTokenGrupoDesdeLista(): Promise<void> {
    const sala = this.salaVirtualCreada();
    if (!sala || this.emitiendoTokenGrupoVirtual()) return;
    const confirmar = await this._feedback.confirmar(
      'Se emitirá un token grupal nuevo y el anterior dejará de funcionar. ¿Deseas continuar?',
      'Renovar token grupal',
      'warning',
      'Renovar token'
    );
    if (!confirmar) return;

    this.emitiendoTokenGrupoVirtual.set(true);
    this._http.post<TokenGrupoVirtual>(`/api/examenes-virtuales/salas/${encodeURIComponent(sala.id)}/token-grupo`, {}).subscribe({
      next: respuesta => {
        this.tokenGrupoVirtual.set(respuesta.tokenGrupo);
        this._guardarTokenSala(sala.id, respuesta.tokenGrupo);
        this.emitiendoTokenGrupoVirtual.set(false);
        this._mostrarToast('Token grupal emitido. Ya puedes copiar la información completa para los estudiantes.', 'info');
      },
      error: err => {
        this.emitiendoTokenGrupoVirtual.set(false);
        this._mostrarToast(err?.error?.message || err?.error?.error || 'No se pudo emitir el token grupal.', 'error');
      }
    });
  }

  private _guardarTokenSala(salaId: string, token: string): void {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(`sea_token_sala_${salaId}`, token);
      }
    } catch (_) {}
  }

  private _recuperarTokenSala(salaId: string): string | null {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return window.sessionStorage.getItem(`sea_token_sala_${salaId}`) || null;
      }
    } catch (_) {}
    return null;
  }

  private _limpiarTokenSala(salaId: string): void {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(`sea_token_sala_${salaId}`);
      }
    } catch (_) {}
  }

  public obtenerEvaluacionActualParaSala(): EvaluacionItemUI | null {
    return this._obtenerEvaluacionSalaActual();
  }

  public _obtenerEvaluacionSalaActual(): EvaluacionItemUI | null {
    if (this.evaluacionSeleccionadaSala()) {
      return this.evaluacionSeleccionadaSala();
    }
    const sala = this.salaVirtualCreada();
    if (sala?.rolExamenId) {
      const encontrada = this.evaluaciones().find(e => e.id === sala.rolExamenId);
      if (encontrada) return encontrada;
    }
    return this.evaluacionSeleccionadaParaParametrizar();
  }

  public obtenerLinkExamenVirtual(): string {
    if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
      return `${window.location.origin}/examen-virtual`;
    }
    return 'https://planificacion.unitepc.edu.bo/examen-virtual';
  }

  public construirMensajeAccesoVirtual(): string {
    const item = this._obtenerEvaluacionSalaActual();
    const sala = this.salaVirtualCreada();
    const token = this.tokenGrupoVirtual() || '';
    const codigoSala = sala?.codigoSala || '';
    const linkExamen = this.obtenerLinkExamenVirtual();

    const lineas: (string | null)[] = [
      '📋 *EVALUACIÓN VIRTUAL · UNITEPC*',
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      item?.materia ? `📚 *Materia:* ${item.codigo ? `[${item.codigo}] ` : ''}${item.materia}` : null,
      (item?.carreraNombre || item?.careerCode) ? `🎓 *Carrera:* ${item.carreraNombre || item.careerCode}` : null,
      item?.grupo ? `👥 *Grupo:* ${item.grupo}` : null,
      item?.docenteNombre ? `👨‍🏫 *Docente:* ${item.docenteNombre}` : null,
      item?.tipo ? `📝 *Evaluación:* ${item.tipo}` : null,
      (item?.fechaDisplay || item?.fecha) ? `📅 *Fecha:* ${item.fechaDisplay || item.fecha}${item.horario ? ` (${item.horario})` : ''}` : null,
      sala?.duracionMinutos ? `⏱️ *Duración:* ${sala.duracionMinutos} minutos` : null,
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      '🌐 *ENLACE DE ACCESO:*',
      linkExamen,
      '',
      '🔑 *DATOS PARA INGRESAR:*',
      codigoSala ? `• *Código de Sala:* ${codigoSala}` : null,
      token ? `• *PIN / Token:* ${token}` : null,
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      'ℹ️ *Instrucciones para el estudiante:*',
      `1. Ingresa al enlace: ${linkExamen}`,
      '2. Introduce tu Código de Estudiante (matrícula institucional).',
      codigoSala && token
        ? `3. Introduce el Código de Sala (${codigoSala}) y el PIN (${token}).`
        : '3. Introduce el Código de Sala y el PIN proporcionados por tu docente.',
      '4. Presiona "Ingresar" y espera en la sala de espera hasta que el docente inicie la evaluación.'
    ];

    return lineas.filter(l => l !== null).join('\n');
  }

  public copiarTokenGrupoDesdeLista(): void {
    const texto = this.construirMensajeAccesoVirtual();
    if (!navigator.clipboard?.writeText) {
      this._mostrarToast('No se pudo acceder al portapapeles. Copia manualmente los datos.', 'error');
      return;
    }
    navigator.clipboard.writeText(texto).then(
      () => this._mostrarToast('Información de acceso copiada para compartir con los estudiantes.', 'info'),
      () => this._mostrarToast('No se pudo copiar automáticamente. Por favor, selecciona y copia los datos.', 'error')
    );
  }

  public copiarSoloToken(): void {
    const token = this.tokenGrupoVirtual();
    if (!token) return;
    if (!navigator.clipboard?.writeText) {
      this._mostrarToast('Selecciona el token y cópialo manualmente.', 'error');
      return;
    }
    navigator.clipboard.writeText(token).then(
      () => this._mostrarToast('PIN de acceso copiado al portapapeles.', 'info'),
      () => this._mostrarToast('No se pudo copiar el token.', 'error')
    );
  }

  public copiarAccesoEstudianteIndividual(acceso: AccesoVirtualGenerado): void {
    const item = this._obtenerEvaluacionSalaActual();
    const sala = this.salaVirtualCreada();
    const codigoSala = sala?.codigoSala || '';
    const linkExamen = this.obtenerLinkExamenVirtual();

    const lineas: (string | null)[] = [
      '📋 *ACCESO A EVALUACIÓN VIRTUAL · UNITEPC*',
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      item?.materia ? `📚 *Materia:* ${item.codigo ? `[${item.codigo}] ` : ''}${item.materia}` : null,
      item?.carreraNombre ? `🎓 *Carrera:* ${item.carreraNombre}` : null,
      item?.grupo ? `👥 *Grupo:* ${item.grupo}` : null,
      item?.docenteNombre ? `👨‍🏫 *Docente:* ${item.docenteNombre}` : null,
      item?.tipo ? `📝 *Evaluación:* ${item.tipo}` : null,
      `👤 *Estudiante:* ${acceso.nombreEstudiante} (${acceso.codigoEstudiante})`,
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      '🌐 *ENLACE DE ACCESO:*',
      linkExamen,
      '',
      '🔑 *DATOS PARA INGRESAR:*',
      codigoSala ? `• *Código de Sala:* ${codigoSala}` : null,
      `• *Token Personal:* ${acceso.token}`,
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      'ℹ️ *Instrucciones:*',
      `1. Ingresa al enlace: ${linkExamen}`,
      `2. Introduce tu Código de Estudiante (${acceso.codigoEstudiante}).`,
      `3. Introduce el Código de Sala (${codigoSala}) y tu Token Personal (${acceso.token}).`,
      '4. Presiona "Ingresar" y espera el inicio del examen.'
    ];

    const texto = lineas.filter(l => l !== null).join('\n');
    if (!navigator.clipboard?.writeText) {
      this._mostrarToast('No se pudo acceder al portapapeles.', 'error');
      return;
    }
    navigator.clipboard.writeText(texto).then(
      () => this._mostrarToast(`Acceso individual copiado para ${acceso.nombreEstudiante}.`, 'info'),
      () => this._mostrarToast('No se pudo copiar el acceso.', 'error')
    );
  }

  public abrirVisorExamenDirecto(): void {
    this._mostrarToast('La vista previa fue retirada. Abra el PDF desde la columna Documentos.', 'info');
  }

  public abrirVisorExamen(item: EvaluacionItemUI, tab: 'examen' | 'patron' = 'examen'): void {
    this.abrirPdfExamen(item);
  }

  public cerrarVisorExamen(): void {
    this.dialogVisorExamen.set(false);
  }

  public getEstudianteActivo(): EstudianteInscrito | undefined {
    const list = this.estudiantesInscritos();
    const idx = this.estudianteSeleccionadoIdx();
    return list[idx] || list[0];
  }

  public getVarianteParaEstudiante(est: EstudianteInscrito): VarianteCompilada | null {
    const list = this.estudiantesInscritos();
    const idx = list.findIndex(e => e.codigo === est.codigo);
    const letra = this.getLetraVarianteParaIndice(idx >= 0 ? idx : 0);
    const tipo = `TIPO ${letra}`;

    const compiladas = this.variantesCompiladas();
    return compiladas.find(v => v.tipo === tipo) || compiladas[0] || null;
  }

  public getNumerosRango(min: number, max: number): number[] {
    const arr: number[] = [];
    for (let i = min; i <= max; i++) {
      arr.push(i);
    }
    return arr;
  }

  // Apertura y descarga de archivos oficiales
  public abrirCuadernilloMasterTypst(): void {
    const resultado = this.resultadoGeneracionTypst();
    if (resultado?.estado === 'COMPLETADO' && resultado.variantes.length > 0) {
      const variante = resultado.variantes.find(v => v.letra === 'A') || resultado.variantes[0];
      window.open(this._urlArchivo(variante.archivoPdfPath), '_blank');
      return;
    }
    this._mostrarToast('No hay exámenes generados disponibles.', 'error');
  }

  public descargarDocumentoSinCartillaDirecto(item: EvaluacionItemUI): void {
    this._sinCartillaService.descargarDocumento(item.id).subscribe({
      next: archivo => {
        const url = window.URL.createObjectURL(archivo);
        const enlace = window.document.createElement('a');
        enlace.href = url;
        enlace.download = `${item.codigo}_examen_sin_cartilla.docx`;
        enlace.click();
        enlace.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(url), 1500);
        this._mostrarToast(`${item.codigo}: archivo oficial del examen descargado.`);
      },
      error: err => {
        this._mostrarToast(err?.error?.error || err?.error?.message || 'No se pudo descargar el archivo oficial del examen.', 'error');
      }
    });
  }

  public dialogDocumentosTandas = signal<boolean>(false);
  public documentosTandas = signal<DocumentoExamen[]>([]);
  public itemDocumentosTandas = signal<EvaluacionItemUI | null>(null);

  public abrirPdfExamen(item: EvaluacionItemUI): void {
    if (!this.puedeMostrarDocumento(item)) {
      this._mostrarToast('El examen PDF estará disponible después de la generación.', 'error');
      return;
    }

    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA') {
      this.descargarDocumentoSinCartillaDirecto(item);
      return;
    }

    this._generacionTypst.listarDocumentosExamen(item.id).subscribe({
      next: documentos => {
        if (!documentos || documentos.length === 0) {
          this._mostrarToast('No se encontró el examen PDF generado.', 'error');
          return;
        }
        if (documentos.length === 1) {
          window.open(this._urlArchivo(documentos[0].archivoPdfPath), '_blank');
          return;
        }
        this.itemDocumentosTandas.set(item);
        this.documentosTandas.set(documentos);
        this.dialogDocumentosTandas.set(true);
      },
      error: err => {
        const mensaje = err?.error?.message || 'No se encontró el examen PDF generado.';
        this._mostrarToast(mensaje, 'error');
      }
    });
  }

  public descargarPdfTanda(doc: DocumentoExamen): void {
    window.open(this._urlArchivo(doc.archivoPdfPath), '_blank');
  }

  public abrirPdfTypstOficial(): void {
    const resultado = this.resultadoGeneracionTypst();
    if (!resultado || resultado.estado !== 'COMPLETADO' || resultado.variantes.length === 0) {
      this._mostrarToast('No hay exámenes generados disponibles. Genere los exámenes primero.', 'error');
      return;
    }

    const est = this.getEstudianteActivo();
    if (est) {
      const mapeo = resultado.mapeos.find(m => m.codigoEstudiante === est.codigo);
      if (mapeo?.cuadernilloPdfPath) {
        window.open(this._urlArchivo(mapeo.cuadernilloPdfPath), '_blank');
        return;
      }
    }

    const varianteA = resultado.variantes.find(v => v.letra === 'A') || resultado.variantes[0];
    if (varianteA?.archivoPdfPath) {
      window.open(this._urlArchivo(varianteA.archivoPdfPath), '_blank');
    }
  }

  public abrirPatronPdfTypst(): void {
    this._mostrarToast('El patrón oficial estará disponible cuando exista una generación persistida para el rol de examen.', 'info');
  }

  public descargarRemarkExcelOficial(): void {
    this._mostrarToast('La matriz Remark oficial estará disponible cuando exista una generación persistida para el rol de examen.', 'info');
  }

  public abrirListaFirmasPdfTypst(item?: EvaluacionItemUI): void {
    this._mostrarToast('La lista oficial de firmas estará disponible cuando exista un documento generado para el rol de examen.', 'info');
  }

  private _urlArchivo(pdfPath: string): string {
    return `/api/archivos?path=${encodeURIComponent(pdfPath)}`;
  }

  public imprimirVentanaLimpia(): void {
    window.print();
  }

  public evaluacionesParaReporteDiario(): EvaluacionItemUI[] {
    const fechaFinal = this.filtroFechaFin || this.fechaActualLocal();
    return this.evaluacionesFiltradas()
      .filter(item => item.fecha === fechaFinal)
      .slice()
      .sort((a, b) => {
        const hora = this.compararHoraEvaluacion(a, b);
        if (hora !== 0) return hora;
        return a.codigo.localeCompare(b.codigo, 'es', { numeric: true, sensitivity: 'base' });
      });
  }

  public formatearFechaReporteDiario(): string {
    const fecha = this.filtroFechaFin || this.fechaActualLocal();
    const partes = fecha.split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : fecha;
  }

  public etiquetaModalidad(item: EvaluacionItemUI): string {
    if (item.modalidad === 'PRESENCIAL_CARTILLA') return 'Con cartilla';
    if (item.modalidad === 'PRESENCIAL_SIN_CARTILLA') return 'Sin cartilla';
    return 'Virtual';
  }

  public imprimirListaSeguimientoDiario(): void {
    const items = this.evaluacionesParaReporteDiario();
    const fechaFinal = this.filtroFechaFin || this.fechaActualLocal();
    // Oficio horizontal: 13 x 8.5 pulgadas (330.2 x 215.9 mm).
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [330.2, 215.9] });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;
    const purple = { r: 51, g: 25, b: 111 };
    const ink = { r: 20, g: 29, b: 49 };
    const muted = { r: 91, g: 105, b: 128 };
    const grid = { r: 205, g: 214, b: 228 };
    const soft = { r: 248, g: 249, b: 251 };
    const texto = (valor: unknown, fallback = '-'): string => {
      const limpio = String(valor ?? '').trim();
      return limpio || fallback;
    };
    const textoCortado = (valor: unknown, ancho: number, fallback = '-'): string[] => {
      return pdf.splitTextToSize(texto(valor, fallback), ancho) as string[];
    };
    const dibujarEncabezado = (numeroPagina: number): number => {
      // Cabecera clara y monocromática, alineada con la previsualización.
      // El contraste se conserva al imprimir en blanco y negro.
      pdf.setTextColor(purple.r, purple.g, purple.b);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.text('SISTEMA DE EVALUACIONES UNITEPC', margin, 10);
      pdf.setTextColor(ink.r, ink.g, ink.b);
      pdf.setFontSize(13);
      pdf.text('REPORTE DIARIO DE SEGUIMIENTO', margin, 18);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text('Control de entrega y recepción de evaluaciones', margin, 24);
      pdf.text(`Fecha: ${this.formatearFechaReporteDiario()}`, pageWidth - margin, 10, { align: 'right' });
      pdf.text(`${items.length} evaluaciones`, pageWidth - margin, 15, { align: 'right' });
      pdf.text(`Página ${numeroPagina}`, pageWidth - margin, 20, { align: 'right' });

      pdf.setDrawColor(purple.r, purple.g, purple.b);
      pdf.setLineWidth(0.7);
      pdf.line(margin, 29, pageWidth - margin, 29);

      const metaY = 34;
      const metaHeight = 16;
      pdf.setFillColor(246, 247, 249);
      pdf.setDrawColor(grid.r, grid.g, grid.b);
      pdf.roundedRect(margin, metaY, contentWidth, metaHeight, 2, 2, 'FD');
      const meta = [
        ['CAMPUS', texto(this.campusSeleccionado()?.name, 'Todos')],
        ['SEDE', texto(this.sedeSeleccionada()?.name, 'Todas')],
        ['CARRERA', texto(this.etiquetaCarreraSeleccionada(), 'Todas')],
        ['PARCIAL', texto(this.filtroParcial, 'Todos')]
      ];
      const metaWidth = contentWidth / meta.length;
      meta.forEach(([label, value], index) => {
        const x = margin + index * metaWidth + 4;
        if (index > 0) pdf.line(margin + index * metaWidth, metaY + 2, margin + index * metaWidth, metaY + metaHeight - 2);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(6.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text(label, x, metaY + 6);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(ink.r, ink.g, ink.b);
        pdf.text(pdf.splitTextToSize(value, metaWidth - 8) as string[], x, metaY + 11, { maxWidth: metaWidth - 8 });
      });
      return 54;
    };
    const columnWidths = [9, 18, 62, 50, 26, 18, 12, 25, 18, 12, 25, 31];
    const headers = ['N°', 'HORA', 'MATERIA / GRUPO', 'DOCENTE', 'MODALIDAD', 'H. RECOJO', 'CANT.', 'FIRMA', 'H. DEV.', 'CANT.', 'FIRMA', 'OBSERVACIONES'];
    const headerHeight = 9;
    let page = 1;
    let y = dibujarEncabezado(page);
    const dibujarCabeceraTabla = (): void => {
      pdf.setFillColor(232, 234, 239);
      pdf.rect(margin, y, contentWidth, headerHeight, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.3);
      pdf.setTextColor(ink.r, ink.g, ink.b);
      let x = margin;
      headers.forEach((header, index) => {
        const align = [0, 1, 4, 5, 6, 8, 9].includes(index) ? 'center' : 'left';
        const textX = align === 'center' ? x + columnWidths[index] / 2 : x + 2;
        const headerLines = pdf.splitTextToSize(header, columnWidths[index] - 3) as string[];
        pdf.setDrawColor(grid.r, grid.g, grid.b);
        pdf.rect(x, y, columnWidths[index], headerHeight, 'S');
        pdf.text(headerLines, textX, y + (headerLines.length > 1 ? 3.8 : 5.8), { align, maxWidth: columnWidths[index] - 3 });
        x += columnWidths[index];
      });
      y += headerHeight;
    };
    dibujarCabeceraTabla();

    items.forEach((item, indice) => {
      const materia = textoCortado(`${texto(item.codigo)} - ${texto(item.materia)}`, columnWidths[2] - 4).slice(0, 1);
      const carrera = texto(item.carreraNombre || item.careerCode, '');
      const grupo = texto(item.grupo);
      const docente = textoCortado(item.docenteNombre, columnWidths[3] - 4).slice(0, 2);
      const rowHeight = 10.2;
      if (y + rowHeight > pageHeight - 14) {
        pdf.setDrawColor(grid.r, grid.g, grid.b);
        pdf.line(margin, pageHeight - 10, pageWidth - margin, pageHeight - 10);
        pdf.setFontSize(6.5);
        pdf.setTextColor(muted.r, muted.g, muted.b);
        pdf.text('Documento de control interno - complete manualmente los campos de entrega, devolucion y observaciones.', margin, pageHeight - 6);
        page += 1;
        pdf.addPage();
        y = dibujarEncabezado(page);
        dibujarCabeceraTabla();
      }
      if (indice % 2 === 1) {
        pdf.setFillColor(soft.r, soft.g, soft.b);
        pdf.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      pdf.setDrawColor(grid.r, grid.g, grid.b);
      let bordeX = margin;
      columnWidths.forEach(ancho => {
        pdf.rect(bordeX, y, ancho, rowHeight, 'S');
        bordeX += ancho;
      });
      let x = margin;
      const dibujarTexto = (lineas: string[], ancho: number, align: 'left' | 'center' = 'left', bold = false): void => {
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.setFontSize(5.6);
        pdf.setTextColor(ink.r, ink.g, ink.b);
        const offset = align === 'center' ? ancho / 2 : 2;
        pdf.text(lineas.slice(0, 2), x + offset, y + 3.3, { align, maxWidth: ancho - 4 });
        x += ancho;
      };
      dibujarTexto([String(indice + 1)], columnWidths[0], 'center', true);
      dibujarTexto([texto(item.hora || item.horario)], columnWidths[1], 'center', true);
      const materiaX = x;
      dibujarTexto(materia, columnWidths[2], 'left', true);
      // Código y asignatura quedan destacados; la segunda línea conserva el
      // grupo visible y separado para facilitar la clasificación manual.
      const grupoEtiqueta = `GRUPO: ${grupo}`;
      const anchoGrupo = pdf.getTextWidth(grupoEtiqueta) + 1;
      const anchoCarrera = Math.max(8, columnWidths[2] - 6 - anchoGrupo);
      const carreraCorta = pdf.splitTextToSize(carrera, anchoCarrera) as string[];
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.2);
        pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.text(carreraCorta[0] || '', materiaX + 2, y + 7.1, { maxWidth: anchoCarrera });
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.2);
      pdf.setTextColor(ink.r, ink.g, ink.b);
      pdf.text(grupoEtiqueta, materiaX + columnWidths[2] - 2, y + 7.1, { align: 'right', maxWidth: anchoGrupo });
      dibujarTexto(docente, columnWidths[3]);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.6);
      pdf.setTextColor(ink.r, ink.g, ink.b);
      pdf.text(pdf.splitTextToSize(texto(this.etiquetaModalidad(item)), columnWidths[4] - 4) as string[], x + columnWidths[4] / 2, y + 3.3, { align: 'center', maxWidth: columnWidths[4] - 4 });
      x += columnWidths[4];
      [5, 6, 7, 8, 9, 10, 11].forEach(index => {
        x += columnWidths[index];
      });
      y += rowHeight;
    });
    if (!items.length) {
      pdf.setTextColor(muted.r, muted.g, muted.b);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.text('No hay evaluaciones para la fecha seleccionada.', pageWidth / 2, y + 12, { align: 'center' });
    }
    pdf.setDrawColor(grid.r, grid.g, grid.b);
    pdf.line(margin, pageHeight - 10, pageWidth - margin, pageHeight - 10);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(muted.r, muted.g, muted.b);
    pdf.text('Documento de control interno - complete manualmente los campos de entrega, devolucion y observaciones.', margin, pageHeight - 6);
    pdf.save(`Reporte_Diario_Seguimiento_UNITEPC_${fechaFinal}.pdf`);
  }

  public abrirBitacora(item: EvaluacionItemUI): void {
    this.evaluacionSeleccionadaParaBitacora.set(item);
    this.auditoriaBitacora.set(item.auditoria || []);
    this.errorBitacora.set('');
    this.cargandoBitacora.set(true);
    this._rolService.listarAuditoria(item.id).subscribe({
      next: auditoria => {
        this.auditoriaBitacora.set(auditoria);
        const actualizado = { ...item, auditoria };
        this.evaluacionSeleccionadaParaBitacora.set(actualizado);
        this.evaluaciones.update(items => items.map(actual =>
          actual.id === item.id ? actualizado : actual
        ));
        this.cargandoBitacora.set(false);
      },
      error: () => {
        this.errorBitacora.set('No se pudo cargar la bitácora de este rol de examen.');
        this.cargandoBitacora.set(false);
      }
    });
  }

  public cerrarBitacora(): void {
    this.evaluacionSeleccionadaParaBitacora.set(null);
    this.auditoriaBitacora.set([]);
    this.errorBitacora.set('');
    this.cargandoBitacora.set(false);
  }

  public ultimaActividad(item: EvaluacionItemUI): AuditoriaRolExamen | undefined {
    return item.auditoria?.[0];
  }

  public formatearFechaHoraAuditoria(fecha?: string): string {
    if (!fecha) return 'Fecha no disponible';
    const fechaNormalizada = fecha.includes('T') ? fecha : fecha.replace(' ', 'T');
    const tieneZona = fechaNormalizada.endsWith('Z') || /[+-]\d{2}(:\d{2})?$/.test(fechaNormalizada);
    const fechaIso = tieneZona ? fechaNormalizada : `${fechaNormalizada}Z`;
    const valor = new Date(fechaIso);
    if (Number.isNaN(valor.getTime())) return fecha.replace('T', ' ');
    return new Intl.DateTimeFormat('es-BO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/La_Paz'
    }).format(valor);
  }

  public descripcionAuditoria(evento: AuditoriaRolExamen): string {
    const accion = evento.accion || '';
    if (accion.startsWith('SUSPENSION_ROL_EXAMEN')) return 'Se suspendió el rol de examen';
    const descripciones: Record<string, string> = {
      CREACION_ROL_EXAMEN: 'Se creó el rol de examen',
      ACTUALIZACION_ROL_EXAMEN: 'Se actualizó el rol de examen',
      VALIDACION_BANCO_PREGUNTAS: 'Se validó el banco de preguntas',
      REVALIDACION_BANCO_PREGUNTAS: 'Se volvió a validar el banco de preguntas',
      ELIMINACION_BANCO_PREGUNTAS: 'Se eliminó el banco de preguntas',
      GENERACION_LOTE_CARTILLAS_OMR: 'Se generaron las marcas OMR',
      CONFIRMACION_IMPRESION_CARTILLAS_OMR: 'Se confirmó la impresión de las marcas OMR',
      RESTABLECIMIENTO_A_VALIDADO: 'Se restableció el rol de examen a Validado',
      TRANSICION_ESTADO: 'Se avanzó el estado del rol de examen'
    };
    return descripciones[accion] || accion.replaceAll('_', ' ').toLowerCase()
      .replace(/^./, letra => letra.toUpperCase());
  }

  public etapaAuditoria(evento: AuditoriaRolExamen): string {
    if (!evento.etapaOrigen || evento.etapaOrigen === '-') {
      return `Estado registrado: ${this.formatearEstadoAuditoria(evento.etapaDestino)}`;
    }
    return `${this.formatearEstadoAuditoria(evento.etapaOrigen)} → ${this.formatearEstadoAuditoria(evento.etapaDestino)}`;
  }

  public detalleAuditoria(evento: AuditoriaRolExamen): string {
    if (!evento.detallesJson) return '';
    try {
      const detalles = JSON.parse(evento.detallesJson) as { motivo?: string };
      return detalles.motivo ? `Motivo: ${detalles.motivo}` : '';
    } catch {
      return '';
    }
  }

  private formatearEstadoAuditoria(estado?: string): string {
    if (!estado) return 'Sin estado';
    return estado.charAt(0).toUpperCase() + estado.slice(1).toLowerCase();
  }

  private auditoriaDeEtapa(item: EvaluacionItemUI, etapa: EtapaEvaluacion): AuditoriaRolExamen | undefined {
    const destino = etapa.toUpperCase();
    return item.auditoria?.find(evento => evento.etapaDestino?.toUpperCase() === destino);
  }

  public solicitarReestablecimiento(item: EvaluacionItemUI): void {
    if (!this.puedeRestablecer(item)) {
      this._mostrarToast('Solo se puede restablecer una evaluación posterior a Validado.', 'error');
      return;
    }
    this.evaluacionSeleccionadaParaReestablecer.set(item);
    this.motivoReestablecimiento = '';
  }

  public cancelarReestablecimiento(): void {
    this.evaluacionSeleccionadaParaReestablecer.set(null);
  }

  public confirmarReestablecimiento(): void {
    const item = this.evaluacionSeleccionadaParaReestablecer();
    const motivo = this.motivoReestablecimiento.trim();
    if (!item || !this.puedeRestablecer(item) || !motivo || this.restableciendo()) return;

    this.restableciendo.set(true);
    this._rolService.restablecerAValidado(item.id, {
      motivo
    }).subscribe({
      next: rol => {
        const actualizado = this._mapearRolResponseA_UI(rol);
        this.evaluaciones.update(items => items.map(actual =>
          actual.id === item.id ? actualizado : actual
        ));
        this.evaluacionSeleccionadaParaReestablecer.set(null);
        this.restableciendo.set(false);
        this._mostrarToast(`${item.codigo}: Restablecido a Validado y registrado en la base de datos.`);
        if (actualizado.modalidad === 'VIRTUAL') {
          this.abrirModalParametrizacion(actualizado);
        }
      },
      error: err => {
        this.restableciendo.set(false);
        const detalle = err?.error?.message || err?.error?.error || 'No se pudo restablecer la evaluación.';
        this._mostrarToast(detalle, 'error');
      }
    });
  }

  public solicitarRestauracion(item: EvaluacionItemUI): void {
    if (!this.puedeRestaurar(item)) {
      this._mostrarToast('Solo se puede restaurar una evaluación que fue restablecida a Validado.', 'error');
      return;
    }
    this.evaluacionSeleccionadaParaRestaurar.set(item);
    this.motivoRestauracion = '';
  }

  public cancelarRestauracion(): void {
    this.evaluacionSeleccionadaParaRestaurar.set(null);
  }

  public confirmarRestauracion(): void {
    const item = this.evaluacionSeleccionadaParaRestaurar();
    if (!item || !this.puedeRestaurar(item) || this.restaurando()) return;

    this.restaurando.set(true);
    this._rolService.restaurarEstadoPrevio(item.id, {
      motivo: this.motivoRestauracion.trim() || undefined
    }).subscribe({
      next: rol => {
        const actualizado = this._mapearRolResponseA_UI(rol);
        this.evaluaciones.update(items => items.map(actual =>
          actual.id === item.id ? actualizado : actual
        ));
        this.evaluacionSeleccionadaParaRestaurar.set(null);
        this.restaurando.set(false);
        this._mostrarToast(`${item.codigo}: Restaurado con éxito al estado '${this.etiquetaPaso(actualizado, actualizado.etapa)}'.`);
      },
      error: err => {
        this.restaurando.set(false);
        const detalle = err?.error?.message || err?.error?.error || 'No se pudo restaurar la evaluación.';
        this._mostrarToast(detalle, 'error');
      }
    });
  }

  public abrirModalReporteDiario(): void {
    this.dialogReporteDiario.set(true);
  }

  public cerrarModalReporteDiario(): void {
    this.dialogReporteDiario.set(false);
  }

  public abrirModalConsultaCuotas(): void {
    this.dialogConsultaCuotas.set(true);
    this.errorConsultaCuotas.set(null);
  }

  public abrirDiagnosticoBancos(): void {
    if (!this.esAdministradorSistema()) return;
    this.rolExamenDiagnosticoSeleccionado.set(null);
    this.dialogDiagnosticoBancos.set(true);
    this.errorDiagnosticoBancos.set(null);
    this.resultadoReparacionBancos.set(null);
    this.escanearBancosCifrado();
  }

  public abrirDiagnosticoBancoIndividual(item: EvaluacionItemUI): void {
    if (!this.esAdministradorSistema()) return;
    this.rolExamenDiagnosticoSeleccionado.set(item);
    this.dialogDiagnosticoBancos.set(true);
    this.errorDiagnosticoBancos.set(null);
    this.resultadoReparacionBancos.set(null);
    this.escanearBancosCifrado();
  }

  public cerrarDiagnosticoBancos(): void {
    this.dialogDiagnosticoBancos.set(false);
    this.rolExamenDiagnosticoSeleccionado.set(null);
  }

  public escanearBancosCifrado(): void {
    if (!this.esAdministradorSistema()) return;
    this.cargandoDiagnosticoBancos.set(true);
    this.errorDiagnosticoBancos.set(null);
    const individual = this.rolExamenDiagnosticoSeleccionado();
    const obs$ = individual
      ? this._bancoService.diagnosticarCifradoPorRolAdmin(individual.id)
      : this._bancoService.diagnosticarCifradoAdmin();
    obs$.subscribe({
      next: res => {
        this.resultadoDiagnosticoBancos.set(res);
        this.cargandoDiagnosticoBancos.set(false);
      },
      error: err => {
        this.errorDiagnosticoBancos.set(err?.error?.message || 'No se pudo completar el escaneo de bancos.');
        this.cargandoDiagnosticoBancos.set(false);
      }
    });
  }

  public repararBancoIndividual(item: DiagnosticoBancoItem): void {
    if (!item.recuperable || this.reparandoBancoId()) return;
    this.reparandoBancoId.set(item.bancoId);
    this.reparandoDiagnosticoBancos.set(true);
    this.errorDiagnosticoBancos.set(null);
    this._bancoService.repararCifradoAdmin([item.bancoId]).subscribe({
      next: res => {
        this.resultadoReparacionBancos.set(res);
        this.reparandoBancoId.set(null);
        this.reparandoDiagnosticoBancos.set(false);
        this.escanearBancosCifrado();
        this._cargarEvaluaciones();
        this._mostrarToast(`Examen ${item.materiaCodigo} (${item.grupo}) reparado correctamente.`, 'success');
      },
      error: err => {
        this.errorDiagnosticoBancos.set(err?.error?.message || `No se pudo reparar ${item.materiaCodigo}.`);
        this.reparandoBancoId.set(null);
        this.reparandoDiagnosticoBancos.set(false);
      }
    });
  }

  public cerrarModalConsultaCuotas(): void {
    this.dialogConsultaCuotas.set(false);
  }

  public limpiarConsultaCuotas(): void {
    this.codigoEstudianteBusquedaCuotas.set('');
    this.resultadoConsultaCuotas.set(null);
    this.errorConsultaCuotas.set(null);
  }

  public consultarCuotasEstudiante(): void {
    const cod = this.codigoEstudianteBusquedaCuotas().trim();
    if (!cod) {
      this.errorConsultaCuotas.set('Ingrese el código o matrícula del estudiante.');
      return;
    }
    this.cargandoConsultaCuotas.set(true);
    this.errorConsultaCuotas.set(null);
    this.resultadoConsultaCuotas.set(null);

    this._rolService.consultarCuotasEstudiante(cod).subscribe({
      next: (resp) => {
        this.resultadoConsultaCuotas.set(resp);
        this.cargandoConsultaCuotas.set(false);
      },
      error: (err) => {
        this.cargandoConsultaCuotas.set(false);
        const detalle = err?.error?.message || err?.message || 'No se pudo obtener información del estudiante.';
        this.errorConsultaCuotas.set(detalle);
      }
    });
  }

  public mostrarTodasLasFechas(): void {
    this.filtroFechaInicio = '';
    this.filtroFechaFin = '';
    this.filtroParcial = 'Todos';
    this.actualizarFiltros();
    this._mostrarToast('Mostrando todas las evaluaciones programadas.');
  }

  public limpiarFiltros(): void {
    const hoy = this.fechaActualLocal();
    this.filtroFechaInicio = hoy;
    this.filtroFechaFin = hoy;
    this.filtroParcial = this._configuracionEvaluaciones.resolverParcialDisplayCorto();
    this.filtroModalidad = 'Todos';
    this.estadosSeleccionados.set([]);
    this.busquedaTexto = '';
    this.actualizarFiltros();
  }

  public actualizarFiltros(): void {
    this.filtrosActualizados.update(valor => valor + 1);
  }

  public cambiarFiltroParcial(valor: string): void {
    this.filtroParcial = valor;
    this.actualizarFiltros();
  }

  public cambiarFiltroModalidad(valor: string): void {
    const modalidades: EvaluacionesDiaComponent['filtroModalidad'][] = [
      'Todos', 'PRESENCIAL_CARTILLA', 'PRESENCIAL_SIN_CARTILLA', 'VIRTUAL'
    ];
    this.filtroModalidad = modalidades.includes(valor as EvaluacionesDiaComponent['filtroModalidad'])
      ? valor as EvaluacionesDiaComponent['filtroModalidad']
      : 'Todos';
    this.actualizarFiltros();
  }

  public cambiarFiltroFechaInicio(valor: string): void {
    this.filtroFechaInicio = valor || '';
    this.actualizarFiltros();
  }

  public cambiarFiltroFechaFin(valor: string): void {
    this.filtroFechaFin = valor || '';
    this.actualizarFiltros();
  }

  public cambiarBusqueda(valor: string): void {
    this.busquedaTexto = valor || '';
    this.actualizarFiltros();
  }

  // =========================================================================
  // CONTROL DE ENTREGA DOCENTE Y HABILITACIÓN POR COLEGIATURA (HOJA OFICIO 8.5x13)
  // =========================================================================

  public resolverClaveParcial(parcial: string): '1P' | '2P' | 'FINAL' | '2DA_INSTANCIA' {
    const tipo = (parcial || '').toLowerCase();
    if (tipo.includes('final')) return 'FINAL';
    if (tipo.includes('2da') || tipo.includes('instancia')) return '2DA_INSTANCIA';
    if (tipo.includes('2do') || tipo.includes('2p') || tipo.includes('segundo')) return '2P';
    return '1P';
  }

  public resolverCuotaHabilitacionParcial(parcial: string): number {
    const cfg = this._configuracionEvaluaciones.configuracion();
    if (cfg?.validarHabilitacionAlumnos === false) {
      return 0;
    }
    const clave = this.resolverClaveParcial(parcial);
    return cfg?.estructuraPreguntas?.[clave]?.cuotaHabilitacion ?? 0;
  }

  public puedeImprimirListaEntrega(item: EvaluacionItemUI): boolean {
    if (!item) return false;
    const etapasValidas: EtapaEvaluacion[] = [
      'Entregado', 'Devuelto', 'Pendiente de notas', 'Calificado', 'Confirmado'
    ];
    const esEtapaValida = etapasValidas.includes(item.etapa);
    const esPresencial = !item.modalidad || item.modalidad === 'PRESENCIAL_CARTILLA' || item.modalidad === 'PRESENCIAL_SIN_CARTILLA';
    return Boolean(esEtapaValida && esPresencial);
  }

  public async abrirListaEntregaDocente(item: EvaluacionItemUI): Promise<void> {
    try {
      this._mostrarToast('Generando Planilla Oficial de Entrega y Control...', 'info');
      const cuotaRequerida = this.resolverCuotaHabilitacionParcial(item.tipo);
      let groupId: string | undefined = item.seaGroupId;
      if (!groupId) {
        groupId = await firstValueFrom(this._resolverGrupoSEA(item));
      }

      let estudiantes: GroupStudentItem[] = [];
      if (groupId) {
        try {
          const res = await firstValueFrom(this._gateway.getStudentsByGroup(groupId).pipe(catchError(() => of([]))));
          if (res && res.length > 0) {
            estudiantes = res;
          }
        } catch (e) {
          console.warn('[abrirListaEntregaDocente] No se pudo consultar gateway por groupId:', e);
        }
      }

      if (!estudiantes || estudiantes.length === 0) {
        if (this.estudiantesInscritos().length > 0) {
          estudiantes = this.estudiantesInscritos().map(e => ({
            studentCode: e.codigo,
            fullName: this._studentService.getNombreCompleto(e),
            courseState: e.courseState || 'CURSANDO',
            groupId: groupId || '',
            syllabusCourseId: '',
            paidInstallments: 5,
            totalInstallments: 5
          }));
        } else if (item.mapeoEstudiantes && item.mapeoEstudiantes.length > 0) {
          estudiantes = item.mapeoEstudiantes.map(m => ({
            studentCode: m.codigoEstudiante,
            fullName: `${m.apellido1 || ''} ${m.apellido2 || ''} ${m.nombres || ''}`.trim() || m.codigoEstudiante,
            courseState: 'CURSANDO',
            groupId: groupId || '',
            syllabusCourseId: '',
            paidInstallments: 5,
            totalInstallments: 5
          }));
        }
      }

      if (!estudiantes || estudiantes.length === 0) {
        this._mostrarToast('No se encontraron estudiantes para generar la planilla de entrega.', 'error');
        return;
      }

      this.generarPdfListaEntregaDocente(item, estudiantes, cuotaRequerida, false);
    } catch (err: any) {
      console.error('Error generando lista de entrega:', err);
      this._mostrarToast('No se pudo generar la planilla de entrega docente: ' + (err?.message || 'Error desconocido'), 'error');
    }
  }

  public generarPdfListaEntregaDocente(
    item: EvaluacionItemUI,
    estudiantes: GroupStudentItem[],
    cuotaRequerida: number,
    isReimpresionActualizada = false
  ): void {
    // Formato American Folio / Legal (8.5 x 13 pulgadas = 215.9 x 330.2 mm)
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
    const pageWidth = 215.9;
    const pageHeight = 330.2;
    const margin = 8;
    const contentWidth = pageWidth - margin * 2; // 199.9 mm

    // Diseño 100% monocromático / blanco y negro para máxima nitidez en impresión oficial
    const black = { r: 0, g: 0, b: 0 };
    const grayHeaderBg = { r: 238, g: 238, b: 238 };
    const grayZebra = { r: 247, g: 247, b: 247 };

    const ordenar = (a: GroupStudentItem, b: GroupStudentItem) => {
      const codA = (a.studentCode || '').trim();
      const codB = (b.studentCode || '').trim();
      const numA = /^\d+$/.test(codA);
      const numB = /^\d+$/.test(codB);
      if (numA && numB) {
        const diff = BigInt(codA) - BigInt(codB);
        if (diff !== 0n) return diff < 0n ? -1 : 1;
        if (codA.length !== codB.length) return codA.length - codB.length;
      } else if (numA !== numB) {
        return numA ? -1 : 1;
      }
      return codA.localeCompare(codB, 'es', { numeric: true, sensitivity: 'base' });
    };
    const habilitados = estudiantes.filter(e => estaEstudianteHabilitadoPorFinanzas(e, cuotaRequerida, item.fecha)).sort(ordenar);
    const noHabilitados = estudiantes.filter(e => !estaEstudianteHabilitadoPorFinanzas(e, cuotaRequerida, item.fecha)).sort(ordenar);

    // Ajuste dinámico de fila para garantizar hasta 50-60 estudiantes en UNA sola cara
    const totalEstudiantes = estudiantes.length;
    const rowHeight = totalEstudiantes <= 15 ? 5.8 : (totalEstudiantes <= 30 ? 5.2 : (totalEstudiantes <= 45 ? 4.5 : 4.0));
    const fontSizeRows = totalEstudiantes <= 15 ? 8.0 : (totalEstudiantes <= 30 ? 7.5 : (totalEstudiantes <= 45 ? 7.0 : 6.5));

    let y = margin;

    // 1. HEADER INSTITUCIONAL (Monocromático)
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.setLineWidth(0.8);
    pdf.line(margin, y, margin + contentWidth, y);
    y += 4;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(black.r, black.g, black.b);
    pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', margin, y);

    pdf.setFontSize(7.5);
    pdf.setFont('helvetica', 'normal');
    pdf.text('DIRECCIÓN DE EVALUACIONES Y GESTIÓN ACADÉMICA', pageWidth - margin, y, { align: 'right' });
    y += 4.5;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    const tituloDoc = isReimpresionActualizada
      ? 'PLANILLA DE ENTREGA Y CONTROL (ACTUALIZADA - POST CONCILIACIÓN DE PAGOS)'
      : 'PLANILLA OFICIAL DE ENTREGA Y CONTROL DE HABILITACIÓN DE EXÁMENES';
    pdf.text(tituloDoc, margin, y);

    const etiquetaFecha = `Fecha de emisión: ${new Date().toLocaleDateString('es-ES')} ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
    pdf.setFontSize(7);
    pdf.setFont('helvetica', 'normal');
    pdf.text(etiquetaFecha, pageWidth - margin, y, { align: 'right' });
    y += 2.5;

    // 2. CAJA DE METADATOS BIEN DISTRIBUIDA (Estructura de 2 columnas balanceadas)
    const boxY = y;
    const boxHeight = 21;
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.setLineWidth(0.35);
    pdf.rect(margin, boxY, contentWidth, boxHeight, 'S');

    // Líneas divisorias horizontales internas
    pdf.setLineWidth(0.2);
    pdf.line(margin, boxY + 5.2, margin + contentWidth, boxY + 5.2);
    pdf.line(margin, boxY + 10.4, margin + contentWidth, boxY + 10.4);
    pdf.line(margin, boxY + 15.6, margin + contentWidth, boxY + 15.6);

    // Divisor vertical central entre Columna Izquierda y Derecha (sólo filas 1 a 3)
    const colMid = margin + 105; // Columna Izquierda: 105 mm | Columna Derecha: 94.9 mm
    pdf.line(colMid, boxY, colMid, boxY + 15.6);

    // Fila 1
    // Columna Izquierda: Materia
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.text('MATERIA:', margin + 2.5, boxY + 3.7);
    pdf.setFont('helvetica', 'normal');
    const materiaTxt = `${item.codigo || ''} - ${item.materia || ''}`.toUpperCase();
    pdf.text(pdf.splitTextToSize(materiaTxt, 86)[0] || materiaTxt, margin + 17, boxY + 3.7);

    // Columna Derecha: Docente
    pdf.setFont('helvetica', 'bold');
    pdf.text('DOCENTE:', colMid + 2.5, boxY + 3.7);
    pdf.setFont('helvetica', 'normal');
    const docenteTxt = `${item.docenteNombre || '-'}${item.docenteCI ? ' (CI: ' + item.docenteCI + ')' : ''}`.toUpperCase();
    pdf.text(pdf.splitTextToSize(docenteTxt, 75)[0] || docenteTxt, colMid + 17, boxY + 3.7);

    // Fila 2
    // Columna Izquierda: Carrera
    pdf.setFont('helvetica', 'bold');
    pdf.text('CARRERA:', margin + 2.5, boxY + 8.9);
    pdf.setFont('helvetica', 'normal');
    const carreraTxt = (item.carreraNombre || item.careerCode || 'Todas las carreras').toUpperCase();
    pdf.text(pdf.splitTextToSize(carreraTxt, 86)[0] || carreraTxt, margin + 17, boxY + 8.9);

    // Columna Derecha: Fecha/Hora y Grupo
    pdf.setFont('helvetica', 'bold');
    pdf.text('FECHA/HORA:', colMid + 2.5, boxY + 8.9);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${item.fecha || ''} ${item.hora || ''}`, colMid + 22, boxY + 8.9);

    pdf.setFont('helvetica', 'bold');
    pdf.text('GRUPO:', colMid + 56, boxY + 8.9);
    pdf.setFont('helvetica', 'normal');
    pdf.text(item.grupo || '-', colMid + 68, boxY + 8.9);

    // Fila 3
    // Columna Izquierda: Evaluación y Modalidad
    pdf.setFont('helvetica', 'bold');
    pdf.text('EVALUACIÓN:', margin + 2.5, boxY + 14.1);
    pdf.setFont('helvetica', 'normal');
    const modalidadTxt = item.modalidad ? item.modalidad.replace('PRESENCIAL_', '') : 'CARTILLA';
    pdf.text(`${item.tipo || '-'} (${modalidadTxt})`, margin + 21, boxY + 14.1);

    // Columna Derecha: Requisito de habilitación
    pdf.setFont('helvetica', 'bold');
    pdf.text('REQUISITO:', colMid + 2.5, boxY + 14.1);
    pdf.setFont('helvetica', 'normal');
    const reglaTxt = cuotaRequerida === 0
      ? 'Sin cuota mínima exigida (Todos habilitados)'
      : `Cancelado hasta la ${cuotaRequerida}ª Cuota de colegiatura`;
    pdf.text(reglaTxt, colMid + 19, boxY + 14.1);

    // Fila 4: Franja de resumen institucional
    pdf.setFillColor(grayHeaderBg.r, grayHeaderBg.g, grayHeaderBg.b);
    pdf.rect(margin, boxY + 15.6, contentWidth, 5.4, 'FD');
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.rect(margin, boxY + 15.6, contentWidth, 5.4, 'S');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    const summaryTxt = `TOTAL INSCRITOS: ${totalEstudiantes} ESTUDIANTES     |     HABILITADOS: ${habilitados.length}     |     NO HABILITADOS (PENDIENTES): ${noHabilitados.length}`;
    pdf.text(summaryTxt, margin + contentWidth / 2, boxY + 19.3, { align: 'center' });

    y = boxY + boxHeight + 4;

    // Helper para variante asignada
    const obtenerVarianteEstudiante = (codigo: string): string => {
      if (item.mapeoEstudiantes && item.mapeoEstudiantes.length > 0) {
        const mapeo = item.mapeoEstudiantes.find(m => m.codigoEstudiante === codigo);
        return mapeo?.letraVariante || '-';
      }
      return '-';
    };

    // 3. TABLA 1: ESTUDIANTES HABILITADOS
    // Cuadrícula 100% simétrica y alineada entre ambas tablas:
    // [N°: 8, CÓDIGO SEA: 24, APELLIDOS Y NOMBRES: 84, VAR.: 12, CUOTAS: 20, FIRMA/CASILLA: 51.9] = 199.9 mm
    const colTable = [8, 24, 84, 12, 20, 51.9];
    const encabezadosH = ['N°', 'CÓDIGO SEA', 'APELLIDOS Y NOMBRES', 'VAR.', 'CUOTAS', 'FIRMA DEL ESTUDIANTE / RECEPCIÓN'];

    // Título Sección Habilitados
    pdf.setFillColor(grayHeaderBg.r, grayHeaderBg.g, grayHeaderBg.b);
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.setLineWidth(0.35);
    pdf.rect(margin, y, contentWidth, 5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.text(`1. ESTUDIANTES HABILITADOS (${habilitados.length}) — ENTREGAR CUADERNILLO Y CARTILLA OMR`, margin + 3, y + 3.6);
    y += 5;

    // Encabezados Tabla Habilitados
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.setLineWidth(0.25);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);

    let curX = margin;
    encabezadosH.forEach((enc, idx) => {
      const align = [0, 1, 3, 4, 5].includes(idx) ? 'center' : 'left';
      const posX = align === 'center' ? curX + colTable[idx] / 2 : curX + 2;
      pdf.rect(curX, y, colTable[idx], 4.5, 'S');
      pdf.text(enc, posX, y + 3.2, { align });
      curX += colTable[idx];
    });
    y += 4.5;

    if (habilitados.length === 0) {
      pdf.setDrawColor(black.r, black.g, black.b);
      pdf.rect(margin, y, contentWidth, 6, 'S');
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(7.2);
      pdf.text('Ningún estudiante habilitado según el criterio de cuotas actual.', margin + contentWidth / 2, y + 4.2, { align: 'center' });
      y += 8;
    } else {
      // Filas Habilitados
      habilitados.forEach((est, index) => {
        if (index % 2 === 1) {
          pdf.setFillColor(grayZebra.r, grayZebra.g, grayZebra.b);
          pdf.rect(margin, y, contentWidth, rowHeight, 'F');
        }

        curX = margin;
        // N°
        pdf.setDrawColor(black.r, black.g, black.b);
        pdf.rect(curX, y, colTable[0], rowHeight, 'S');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(fontSizeRows);
        pdf.text(String(index + 1), curX + colTable[0] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[0];

        // Código SEA
        pdf.rect(curX, y, colTable[1], rowHeight, 'S');
        pdf.setFont('helvetica', 'bold');
        pdf.text(est.studentCode || '', curX + colTable[1] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[1];

        // Nombres
        pdf.rect(curX, y, colTable[2], rowHeight, 'S');
        pdf.setFont('helvetica', 'normal');
        const nombreLimpio = (est.fullName || '').trim().toUpperCase();
        pdf.text(pdf.splitTextToSize(nombreLimpio, colTable[2] - 3)[0] || nombreLimpio, curX + 2, y + rowHeight * 0.7);
        curX += colTable[2];

        // Variante
        pdf.rect(curX, y, colTable[3], rowHeight, 'S');
        pdf.setFont('helvetica', 'bold');
        const varAsig = obtenerVarianteEstudiante(est.studentCode);
        pdf.text(varAsig, curX + colTable[3] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[3];

        // Cuotas
        pdf.rect(curX, y, colTable[4], rowHeight, 'S');
        pdf.setFont('helvetica', 'bold');
        const tieneAut = tieneAutorizacionFinancieraVigente(est, item.fecha);
        const cuotasTxt = `${est.paidInstallments ?? 0} / ${est.totalInstallments ?? 5}${tieneAut && (est.paidInstallments ?? 0) < cuotaRequerida ? ' (Aut.)' : ''}`;
        pdf.text(cuotasTxt, curX + colTable[4] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[4];

        // Firma
        pdf.rect(curX, y, colTable[5], rowHeight, 'S');
        curX += colTable[5];

        y += rowHeight;
      });
    }

    y += 4;

    // 4. TABLA 2: ESTUDIANTES NO HABILITADOS
    // Utiliza exactamente las mismas columnas y anchos para alineación vertical perfecta
    const encabezadosNH = ['N°', 'CÓDIGO SEA', 'APELLIDOS Y NOMBRES', 'VAR.', 'CUOTAS', '[ X ] REGULARIZÓ EN CAJA'];

    // Título Sección No Habilitados
    pdf.setFillColor(grayHeaderBg.r, grayHeaderBg.g, grayHeaderBg.b);
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.setLineWidth(0.35);
    pdf.rect(margin, y, contentWidth, 5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.text(
      `2. ESTUDIANTES NO HABILITADOS (${noHabilitados.length}) — NO ENTREGAR EXAMEN (SALVO PAGO EN CAJA CON RECIBO)`,
      margin + 3,
      y + 3.6
    );
    y += 5;

    if (noHabilitados.length === 0) {
      pdf.setDrawColor(black.r, black.g, black.b);
      pdf.rect(margin, y, contentWidth, 6, 'S');
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(7.2);
      pdf.text('Ningún estudiante inhabilitado. La totalidad del grupo cumple con los requisitos de cuotas.', margin + contentWidth / 2, y + 4.2, { align: 'center' });
      y += 8;
    } else {
      // Encabezados Tabla No Habilitados
      pdf.setDrawColor(black.r, black.g, black.b);
      pdf.setLineWidth(0.25);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.8);

      curX = margin;
      encabezadosNH.forEach((enc, idx) => {
        const align = [0, 1, 3, 4, 5].includes(idx) ? 'center' : 'left';
        const posX = align === 'center' ? curX + colTable[idx] / 2 : curX + 2;
        pdf.rect(curX, y, colTable[idx], 4.5, 'S');
        pdf.text(enc, posX, y + 3.2, { align });
        curX += colTable[idx];
      });
      y += 4.5;

      noHabilitados.forEach((est, index) => {
        if (index % 2 === 1) {
          pdf.setFillColor(grayZebra.r, grayZebra.g, grayZebra.b);
          pdf.rect(margin, y, contentWidth, rowHeight, 'F');
        }

        curX = margin;
        // N°
        pdf.setDrawColor(black.r, black.g, black.b);
        pdf.rect(curX, y, colTable[0], rowHeight, 'S');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(fontSizeRows);
        pdf.text(String(index + 1), curX + colTable[0] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[0];

        // Código SEA
        pdf.rect(curX, y, colTable[1], rowHeight, 'S');
        pdf.setFont('helvetica', 'bold');
        pdf.text(est.studentCode || '', curX + colTable[1] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[1];

        // Nombres
        pdf.rect(curX, y, colTable[2], rowHeight, 'S');
        pdf.setFont('helvetica', 'normal');
        const nombreLimpio = (est.fullName || '').trim().toUpperCase();
        pdf.text(pdf.splitTextToSize(nombreLimpio, colTable[2] - 3)[0] || nombreLimpio, curX + 2, y + rowHeight * 0.7);
        curX += colTable[2];

        // Variante
        pdf.rect(curX, y, colTable[3], rowHeight, 'S');
        pdf.setFont('helvetica', 'bold');
        const varAsig = obtenerVarianteEstudiante(est.studentCode);
        pdf.text(varAsig, curX + colTable[3] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[3];

        // Cuotas Pagadas
        pdf.rect(curX, y, colTable[4], rowHeight, 'S');
        pdf.setFont('helvetica', 'bold');
        const cuotasTxt = `${est.paidInstallments ?? 0} / ${est.totalInstallments ?? 5}`;
        pdf.text(cuotasTxt, curX + colTable[4] / 2, y + rowHeight * 0.7, { align: 'center' });
        curX += colTable[4];

        // Casilla [ X ] para marcar con lapicero si regularizó pago en caja
        pdf.rect(curX, y, colTable[5], rowHeight, 'S');
        const boxSize = Math.min(3.8, rowHeight - 1.2);
        const boxCheckX = curX + 5;
        const boxCheckY = y + (rowHeight - boxSize) / 2;
        pdf.setDrawColor(black.r, black.g, black.b);
        pdf.setLineWidth(0.4);
        pdf.rect(boxCheckX, boxCheckY, boxSize, boxSize, 'S');

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(fontSizeRows * 0.92);
        pdf.text('Pagó en caja (con boleta)', boxCheckX + boxSize + 2.5, y + rowHeight * 0.7);
        curX += colTable[5];

        y += rowHeight;
      });
    }

    // 5. PIE DE PÁGINA SIMPLE Y LIMPIO (Sin recuadros de firmas, según solicitud del usuario)
    pdf.setDrawColor(black.r, black.g, black.b);
    pdf.setLineWidth(0.4);
    pdf.line(margin, pageHeight - margin - 4, margin + contentWidth, pageHeight - margin - 4);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(black.r, black.g, black.b);
    pdf.text(
      'SISTEMA DE EVALUACIONES UNITEPC · PLANILLA OFICIAL DE CONTROL · Marcar [X] solo si el estudiante presenta boleta oficial de caja.',
      margin,
      pageHeight - margin - 1.5
    );
    pdf.text(
      'Hoja Oficio (8.5" x 13")',
      pageWidth - margin,
      pageHeight - margin - 1.5,
      { align: 'right' }
    );

    // Guardar blob y preparar modal de previsualización inmediata
    const blob = pdf.output('blob');
    const url = URL.createObjectURL(blob);
    const segura = this._sanitizer.bypassSecurityTrustResourceUrl(url);
    const nombre = `Planilla_Entrega_${item.codigo || 'MAT'}_${item.grupo || 'G1'}_Oficio.pdf`;

    this.previewListaEntrega.set({
      url,
      segura,
      nombre,
      totalEstudiantes,
      totalHabilitados: habilitados.length,
      totalNoHabilitados: noHabilitados.length
    });
  }

  public async procesarTransicionAEntregado(item: EvaluacionItemUI): Promise<void> {
    try {
      this._mostrarToast('Consultando nómina para snapshot de entrega...', 'info');
      const cuotaRequerida = this.resolverCuotaHabilitacionParcial(item.tipo);
      let groupId: string | undefined = item.seaGroupId;
      if (!groupId) {
        groupId = await firstValueFrom(this._resolverGrupoSEA(item));
      }

      let estudiantes: GroupStudentItem[] = [];
      if (groupId) {
        try {
          const res = await firstValueFrom(this._gateway.getStudentsByGroup(groupId).pipe(catchError(() => of([]))));
          if (res && res.length > 0) estudiantes = res;
        } catch (e) {
          console.warn('[procesarTransicionAEntregado] Error consultando gateway:', e);
        }
      }

      if (!estudiantes || estudiantes.length === 0) {
        if (this.estudiantesInscritos().length > 0) {
          estudiantes = this.estudiantesInscritos().map(e => ({
            studentCode: e.codigo,
            fullName: this._studentService.getNombreCompleto(e),
            courseState: e.courseState || 'CURSANDO',
            groupId: groupId || '',
            syllabusCourseId: '',
            paidInstallments: 5,
            totalInstallments: 5
          }));
        } else if (item.mapeoEstudiantes && item.mapeoEstudiantes.length > 0) {
          estudiantes = item.mapeoEstudiantes.map(m => ({
            studentCode: m.codigoEstudiante,
            fullName: `${m.apellido1 || ''} ${m.apellido2 || ''} ${m.nombres || ''}`.trim() || m.codigoEstudiante,
            courseState: 'CURSANDO',
            groupId: groupId || '',
            syllabusCourseId: '',
            paidInstallments: 5,
            totalInstallments: 5
          }));
        }
      }

      const snapshotPayload = {
        fechaEntrega: new Date().toISOString(),
        cuotaRequerida,
        totalEstudiantes: estudiantes.length,
        estudiantes: estudiantes.map(e => ({
          studentCode: e.studentCode,
          fullName: e.fullName,
          paidInstallments: e.paidInstallments ?? 0,
          totalInstallments: e.totalInstallments ?? 5,
          habilitado: estaEstudianteHabilitadoPorFinanzas(e, cuotaRequerida, item.fecha),
          autorizacionFinanciera: tieneAutorizacionFinancieraVigente(e, item.fecha)
        }))
      };
      const snapshotJson = JSON.stringify(snapshotPayload);

      this._rolService.transicionarEstado(item.id, {
        nuevoEstado: 'ENTREGADO',
        snapshotEntregaEstudiantesJson: snapshotJson
      }).subscribe({
        next: rolActualizado => {
          item.etapa = 'Entregado';
          item.estado = 'ENTREGADO';
          item.snapshotEntregaEstudiantesJson = snapshotJson;
          this.evaluaciones.update(items => [...items]);
          const habCount = snapshotPayload.estudiantes.filter(s => s.habilitado).length;
          this._mostrarToast(`Examen entregado al docente. Snapshot registrado (${habCount} habilitados de ${estudiantes.length}).`);
          // Abrir de inmediato la planilla oficial de entrega docente en pantalla
          this.generarPdfListaEntregaDocente(item, estudiantes, cuotaRequerida, false);
        },
        error: err => {
          this._mostrarToast('No se pudo registrar la entrega: ' + (err?.error?.message || err?.message), 'error');
        }
      });
    } catch (err: any) {
      this._mostrarToast('Error procesando entrega: ' + (err?.message || ''), 'error');
    }
  }

  public toggleEstudianteRindio(codigo: string): void {
    this.regularizadosMarcadosRindieron.update(set => {
      const nuevo = new Set(set);
      if (nuevo.has(codigo)) {
        nuevo.delete(codigo);
      } else {
        nuevo.add(codigo);
      }
      return nuevo;
    });
  }

  public esEstudianteRindio(codigo: string): boolean {
    return this.regularizadosMarcadosRindieron().has(codigo);
  }

  public seleccionarTodosRegularizados(seleccionar: boolean): void {
    const conciliacion = this.conciliacionDevolucionActual();
    if (!conciliacion?.estudiantesRegularizados) return;
    if (seleccionar) {
      const todos = new Set(conciliacion.estudiantesRegularizados.map(e => e.studentCode));
      this.regularizadosMarcadosRindieron.set(todos);
    } else {
      this.regularizadosMarcadosRindieron.set(new Set());
    }
  }

  public abrirModalConciliacionManual(item: EvaluacionItemUI): void {
    this.procesarTransicionADevuelto(item, true);
  }

  public procesarTransicionADevuelto(item: EvaluacionItemUI, forzarApertura = false): void {
    this.procesandoConciliacionDevolucion.set(true);
    this._rolService.verificarRegularizaciones(item.id, this.esEntornoLocal).subscribe({
      next: conciliacion => {
        this.procesandoConciliacionDevolucion.set(false);
        const hayRegularizados = !!(conciliacion && conciliacion.hayCambios && conciliacion.estudiantesRegularizados && conciliacion.estudiantesRegularizados.length > 0);

        if (hayRegularizados || forzarApertura) {
          this.conciliacionDevolucionActual.set(conciliacion);
          this.evaluacionParaDevolucion.set(item);
          if (conciliacion?.estudiantesRegularizados && conciliacion.estudiantesRegularizados.length > 0) {
            const todos = new Set(conciliacion.estudiantesRegularizados.map(e => e.studentCode));
            this.regularizadosMarcadosRindieron.set(todos);
          } else {
            this.regularizadosMarcadosRindieron.set(new Set());
          }
          this.dialogConciliacionDevolucion.set(true);
        } else {
          this._ejecutarTransicionDevolucion(item);
        }
      },
      error: err => {
        this.procesandoConciliacionDevolucion.set(false);
        console.warn('Error verificando conciliación, procediendo con devolución:', err);
        this._ejecutarTransicionDevolucion(item);
      }
    });
  }

  public _ejecutarTransicionDevolucion(item: EvaluacionItemUI, infoConciliacion?: { totalRegularizados: number; rindieron: string[] }): void {
    this._rolService.transicionarEstado(item.id, {
      nuevoEstado: 'DEVUELTO'
    }).subscribe({
      next: rolActualizado => {
        item.etapa = 'Devuelto';
        item.estado = 'DEVUELTO';
        this.evaluaciones.update(items => [...items]);
        if (infoConciliacion && infoConciliacion.totalRegularizados > 0) {
          this._mostrarToast(`Examen registrado como DEVUELTO. Conciliación: ${infoConciliacion.rindieron.length} de ${infoConciliacion.totalRegularizados} regularizados rindieron prueba.`, 'success');
        } else {
          this._mostrarToast(`Examen registrado como DEVUELTO. Control verificado (0 pagos de último momento).`);
        }
      },
      error: err => {
        this._mostrarToast('No se pudo registrar la devolución: ' + (err?.error?.message || err?.message), 'error');
      }
    });
  }

  public cerrarModalConciliacion(): void {
    this.dialogConciliacionDevolucion.set(false);
    this.conciliacionDevolucionActual.set(null);
    this.evaluacionParaDevolucion.set(null);
    this.regularizadosMarcadosRindieron.set(new Set());
  }

  public confirmarDevolucionConRegularizados(): void {
    const item = this.evaluacionParaDevolucion();
    const conciliacion = this.conciliacionDevolucionActual();
    if (!item) return;

    const rindieron = Array.from(this.regularizadosMarcadosRindieron());
    const totalReg = conciliacion?.estudiantesRegularizados?.length || 0;

    const payload = {
      fechaDevolucion: new Date().toISOString(),
      cuotaRequerida: conciliacion?.cuotaRequerida ?? this.resolverCuotaHabilitacionParcial(item.tipo),
      totalEstudiantes: conciliacion?.totalEstudiantes ?? item.estudiantesInscritosCount ?? 0,
      totalHabilitadosInicial: conciliacion?.totalHabilitadosInicial ?? 0,
      totalHabilitadosFinal: conciliacion?.totalHabilitadosActual ?? 0,
      huboCambioHabilitados: totalReg > 0,
      estudiantesRegularizados: conciliacion?.estudiantesRegularizados || [],
      estudiantesRegularizadosQueRindieron: rindieron,
      usuarioRegistro: this._auth.usuario()?.usuario || 'PERSONAL_EVALUACIONES'
    };
    const payloadJson = JSON.stringify(payload);
    item.conciliacionDevolucionJson = payloadJson;

    this._rolService.guardarConciliacionDevolucion(item.id, payloadJson).subscribe({
      next: () => {
        this.cerrarModalConciliacion();
        if (item.etapa === 'Devuelto') {
          this._mostrarToast(`Conciliación actualizada: ${rindieron.length} estudiantes marcados que rindieron examen.`, 'success');
        } else {
          this._ejecutarTransicionDevolucion(item, { totalRegularizados: totalReg, rindieron });
        }
        if (totalReg > 0) {
          this.generarPdfActaRegularizaciones([item], false);
        }
      },
      error: () => {
        this.cerrarModalConciliacion();
        if (item.etapa !== 'Devuelto') {
          this._ejecutarTransicionDevolucion(item, { totalRegularizados: totalReg, rindieron });
        }
        if (totalReg > 0) {
          this.generarPdfActaRegularizaciones([item], false);
        }
      }
    });
  }

  public async reimprimirListaActualizada(): Promise<void> {
    const item = this.evaluacionParaDevolucion();
    const conciliacion = this.conciliacionDevolucionActual();
    if (!item) return;

    try {
      this._mostrarToast('Generando Planilla Actualizada con Pagos Regularizados...', 'info');
      const cuotaRequerida = conciliacion?.cuotaRequerida ?? this.resolverCuotaHabilitacionParcial(item.tipo);

      let estudiantes: GroupStudentItem[] = [];
      if (conciliacion?.estudiantesActuales && conciliacion.estudiantesActuales.length > 0) {
        estudiantes = conciliacion.estudiantesActuales.map(e => ({
          studentCode: e.studentCode,
          fullName: e.fullName,
          courseState: 'CURSANDO',
          groupId: item.seaGroupId || '',
          syllabusCourseId: '',
          paidInstallments: e.paidInstallments,
          totalInstallments: e.totalInstallments
        }));
      } else {
        let groupId: string | undefined = item.seaGroupId;
        if (!groupId) {
          groupId = await firstValueFrom(this._resolverGrupoSEA(item));
        }
        if (groupId) {
          estudiantes = await firstValueFrom(this._gateway.getStudentsByGroup(groupId).pipe(catchError(() => of([])))) || [];
        }
      }

      const rindieronSet = this.regularizadosMarcadosRindieron();
      const estudiantesMarcados = estudiantes.map(e => {
        if (rindieronSet.has(e.studentCode)) {
          return {
            ...e,
            fullName: `${e.fullName} [REGULARIZADO EN CAJA · RINDIÓ EXAMEN]`
          };
        }
        return e;
      });

      this.generarPdfListaEntregaDocente(item, estudiantesMarcados, cuotaRequerida, true);
    } catch (err: any) {
      console.error('Error al reimprimir lista actualizada:', err);
      this._mostrarToast('No se pudo reimprimir la lista actualizada: ' + (err?.message || ''), 'error');
    }
  }

  public imprimirIframeEntrega(): void {
    const preview = this.previewListaEntrega();
    if (!preview) return;
    const win = window.open(preview.url, '_blank');
    if (!win) {
      this.descargarPdfListaEntrega();
    }
  }

  public descargarPdfListaEntrega(): void {
    const preview = this.previewListaEntrega();
    if (!preview) return;
    const a = document.createElement('a');
    a.href = preview.url;
    a.download = preview.nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  public cerrarPreviewListaEntrega(): void {
    const prev = this.previewListaEntrega();
    if (prev?.url) {
      URL.revokeObjectURL(prev.url);
    }
    this.previewListaEntrega.set(null);
  }

  public tieneConciliacionConRegularizados(item: EvaluacionItemUI): boolean {
    if (!item?.conciliacionDevolucionJson) return false;
    try {
      const data = typeof item.conciliacionDevolucionJson === 'string'
        ? JSON.parse(item.conciliacionDevolucionJson)
        : item.conciliacionDevolucionJson;
      return Boolean(data?.huboCambioHabilitados && data?.estudiantesRegularizados && data.estudiantesRegularizados.length > 0);
    } catch {
      return false;
    }
  }

  public abrirActaConciliacionIndividual(item: EvaluacionItemUI): void {
    if (!this.tieneConciliacionConRegularizados(item)) {
      this._mostrarToast('Esta materia no tiene registro de regularizaciones en devolución.', 'info');
      return;
    }
    this.generarPdfActaRegularizaciones([item], false);
  }

  public generarActaConsolidadaMateriasConRegularizaciones(): void {
    const materiasConCambio = this.evaluaciones().filter(item => this.tieneConciliacionConRegularizados(item));
    if (materiasConCambio.length === 0) {
      this._mostrarToast('No hay materias con cambios de habilitados (regularizaciones en caja) entre la entrega y devolución en la vista actual.', 'info');
      return;
    }
    this.generarPdfActaRegularizaciones(materiasConCambio, true);
  }

  public generarPdfActaRegularizaciones(
    items: EvaluacionItemUI[],
    esConsolidado = false
  ): void {
    if (!items || items.length === 0) {
      this._mostrarToast('No hay materias con regularizaciones para generar el documento.', 'warning');
      return;
    }

    // Formato American Folio / Oficio (8.5 x 13 pulgadas = 215.9 x 330.2 mm)
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
    const pageWidth = 215.9;
    const pageHeight = 330.2;
    const margin = 8;
    const contentWidth = pageWidth - margin * 2; // 199.9 mm

    const black = { r: 0, g: 0, b: 0 };
    const grayBg = { r: 240, g: 240, b: 240 };
    const grayZebra = { r: 248, g: 248, b: 248 };

    let y = margin;

    const imprimirEncabezado = (paginaNum: number) => {
      pdf.setDrawColor(black.r, black.g, black.b);
      pdf.setLineWidth(0.8);
      pdf.line(margin, y, margin + contentWidth, y);
      y += 4;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10.5);
      pdf.setTextColor(black.r, black.g, black.b);
      pdf.text('UNIVERSIDAD TÉCNICA PRIVADA COSMOS - UNITEPC', margin, y);

      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'normal');
      pdf.text('DIRECCIÓN DE EVALUACIONES Y GESTIÓN ACADÉMICA', pageWidth - margin, y, { align: 'right' });
      y += 4.5;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      const tituloDoc = esConsolidado
        ? 'ACTA CONSOLIDADA DE MATERIAS CON REGULARIZACIONES DE CAJA (DEVOLUCIÓN)'
        : 'ACTA OFICIAL DE CONCILIACIÓN Y REGULARIZACIÓN DE ESTUDIANTES EN CAJA';
      pdf.text(tituloDoc, margin, y);

      const fechaStr = new Date().toLocaleString('es-BO', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit'
      });
      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Emisión: ${fechaStr} | Pág. ${paginaNum}`, pageWidth - margin, y, { align: 'right' });
      y += 4;

      pdf.setLineWidth(0.4);
      pdf.line(margin, y, margin + contentWidth, y);
      y += 4;

      // Banner resumen
      pdf.setFillColor(grayBg.r, grayBg.g, grayBg.b);
      pdf.rect(margin, y, contentWidth, 6, 'FD');
      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'bold');
      const sedeNombre = this.sedeSeleccionada()?.name || 'Todas las sedes';
      pdf.text(`SEDE / CAMPUS: ${sedeNombre} | GESTIÓN: 2-2026 | MATERIAS CON CAMBIO DE HABILITADOS: ${items.length}`, margin + 2, y + 4.2);
      y += 9;
    };

    let paginaActual = 1;
    imprimirEncabezado(paginaActual);

    // Iterar por cada materia con regularizaciones
    items.forEach((item, index) => {
      let data: any = {};
      try {
        data = typeof item.conciliacionDevolucionJson === 'string'
          ? JSON.parse(item.conciliacionDevolucionJson)
          : (item.conciliacionDevolucionJson || {});
      } catch {
        data = {};
      }

      const regularizados: any[] = data.estudiantesRegularizados || [];
      const rindieronSet = new Set<string>(data.estudiantesRegularizadosQueRindieron || []);

      // Verificar si cabe la tarjeta de materia + tabla en la página actual
      const alturaEstimada = 24 + (Math.max(1, regularizados.length) * 6) + 8;
      if (y + alturaEstimada > pageHeight - 32) {
        pdf.addPage();
        paginaActual++;
        y = margin;
        imprimirEncabezado(paginaActual);
      }

      // Tarjeta de la materia
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.3);
      pdf.setFillColor(245, 245, 245);
      pdf.rect(margin, y, contentWidth, 14, 'FD');

      pdf.setFontSize(8.5);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`${index + 1}. MATERIA: [${item.codigo}] ${item.materia}  ·  GRUPO: ${item.grupo}  ·  EVALUACIÓN: ${item.tipo}`, margin + 2, y + 4);

      pdf.setFontSize(7.2);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`DOCENTE: ${item.docenteNombre || '-'} (CI: ${item.docenteCI || '-'})   |   FECHA/HORA: ${item.fechaDisplay || '-'} ${item.horario || '-'}   |   AULA: ${item.aula || '-'}`, margin + 2, y + 8);

      pdf.setFont('helvetica', 'bold');
      const habInicial = data.totalHabilitadosInicial ?? '-';
      const habFinal = data.totalHabilitadosFinal ?? '-';
      const totalEst = data.totalEstudiantes ?? item.estudiantesInscritosCount ?? '-';
      const habTxt = `ESTADO HABILITACIÓN: Al entregar: ${habInicial}/${totalEst}   -->   Al devolver: ${habFinal}/${totalEst}   (+${regularizados.length} regularizados en caja durante examen)`;
      pdf.text(habTxt, margin + 2, y + 12);
      y += 16;

      // Encabezado de tabla de estudiantes regularizados
      const colW = [10, 26, 82, 34, 47.9]; // suma = 199.9 mm
      const xCols = [
        margin,
        margin + colW[0],
        margin + colW[0] + colW[1],
        margin + colW[0] + colW[1] + colW[2],
        margin + colW[0] + colW[1] + colW[2] + colW[3]
      ];

      pdf.setFillColor(230, 230, 230);
      pdf.rect(margin, y, contentWidth, 5.5, 'FD');
      pdf.setFontSize(7.0);
      pdf.setFont('helvetica', 'bold');
      pdf.text('N°', xCols[0] + 5, y + 3.8, { align: 'center' });
      pdf.text('CÓDIGO SEA', xCols[1] + 13, y + 3.8, { align: 'center' });
      pdf.text('APELLIDOS Y NOMBRES', xCols[2] + 2, y + 3.8);
      pdf.text('CUOTAS CANCELADAS', xCols[3] + 17, y + 3.8, { align: 'center' });
      pdf.text('¿ALCANZÓ A RENDIR EXAMEN?', xCols[4] + 24, y + 3.8, { align: 'center' });
      y += 5.5;

      if (regularizados.length === 0) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(7.5);
        pdf.text('No se registraron regularizaciones en caja durante el examen.', margin + 4, y + 4);
        y += 6;
      } else {
        regularizados.forEach((est, idx) => {
          if (y + 6 > pageHeight - 32) {
            pdf.addPage();
            paginaActual++;
            y = margin;
            imprimirEncabezado(paginaActual);
          }

          const esPar = idx % 2 === 1;
          if (esPar) {
            pdf.setFillColor(grayZebra.r, grayZebra.g, grayZebra.b);
            pdf.rect(margin, y, contentWidth, 5.5, 'F');
          }
          pdf.rect(margin, y, contentWidth, 5.5, 'S');

          const rindio = rindieronSet.has(est.studentCode);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.0);
          pdf.text(String(idx + 1), xCols[0] + 5, y + 3.8, { align: 'center' });
          pdf.text(String(est.studentCode), xCols[1] + 13, y + 3.8, { align: 'center' });
          pdf.text(String(est.fullName || ''), xCols[2] + 2, y + 3.8);
          
          const cuotasVal = est.cuotasActuales ?? est.paidInstallments ?? '-';
          const reqVal = data.cuotaRequerida ?? 3;
          const cuotasTxt = `${cuotasVal} / 5 cuotas (Mín. Req: ${reqVal}ª cuota)`;
          pdf.text(cuotasTxt, xCols[3] + 17, y + 3.8, { align: 'center' });

          // Marca de examen rendido
          if (rindio) {
            pdf.setFont('helvetica', 'bold');
            pdf.text('[ X ] SÍ RINDIÓ EXAMEN (Boleta presentada)', xCols[4] + 3, y + 3.8);
          } else {
            pdf.setFont('helvetica', 'normal');
            pdf.text('[   ] NO RINDIÓ EXAMEN (No se presentó)', xCols[4] + 3, y + 3.8);
          }
          y += 5.5;
        });
      }

      y += 5; // Espacio entre materias
    });

    // Sección de Firmas al pie
    if (y + 30 > pageHeight - margin) {
      pdf.addPage();
      y = margin + 12;
    } else {
      y += 10;
    }

    const firmWidth = 55;
    const yFirma = y + 14;
    // 1. Personal Evaluaciones
    pdf.setLineWidth(0.4);
    pdf.line(margin + 5, yFirma, margin + 5 + firmWidth, yFirma);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.text('PERSONAL DE EVALUACIONES', margin + 5 + firmWidth / 2, yFirma + 3.5, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.text('Recepción y Verificación', margin + 5 + firmWidth / 2, yFirma + 6.5, { align: 'center' });

    // 2. Docente Titular
    const xDoc = margin + (contentWidth - firmWidth) / 2;
    pdf.line(xDoc, yFirma, xDoc + firmWidth, yFirma);
    pdf.setFont('helvetica', 'bold');
    pdf.text('DOCENTE TITULAR', xDoc + firmWidth / 2, yFirma + 3.5, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.text('Conformidad de Asistencia', xDoc + firmWidth / 2, yFirma + 6.5, { align: 'center' });

    // 3. Responsable Caja / Cobranzas
    const xCaja = margin + contentWidth - firmWidth - 5;
    pdf.line(xCaja, yFirma, xCaja + firmWidth, yFirma);
    pdf.setFont('helvetica', 'bold');
    pdf.text('CAJA / COBRANZAS', xCaja + firmWidth / 2, yFirma + 3.5, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.text('Verificación de Boletas', xCaja + firmWidth / 2, yFirma + 6.5, { align: 'center' });

    // Generar Blob y abrir preview
    const blob = pdf.output('blob');
    const url = URL.createObjectURL(blob);
    const segura = this._sanitizer.bypassSecurityTrustResourceUrl(url);

    const docNombre = esConsolidado
      ? `Acta_Consolidada_Regularizaciones_${new Date().toISOString().slice(0, 10)}.pdf`
      : `Acta_Regularizacion_${items[0]?.codigo || 'Materia'}_${items[0]?.grupo || ''}.pdf`;

    const totalReg = items.reduce((acc, it) => {
      try {
        const d = typeof it.conciliacionDevolucionJson === 'string'
          ? JSON.parse(it.conciliacionDevolucionJson)
          : (it.conciliacionDevolucionJson || {});
        return acc + (d.estudiantesRegularizados?.length || 0);
      } catch { return acc; }
    }, 0);

    this.previewListaEntrega.set({
      url,
      segura,
      nombre: docNombre,
      totalEstudiantes: items.length,
      totalHabilitados: items.length,
      totalNoHabilitados: 0,
      titulo: esConsolidado
        ? 'Acta Consolidada de Materias con Regularizaciones (Devolución)'
        : `Acta de Regularizaciones en Devolución · ${items[0]?.codigo} (${items[0]?.grupo})`,
      subtitulo: esConsolidado 
        ? `Consolidado de ${items.length} materia(s) que tuvieron cambios de habilitados al devolver`
        : `Materia ${items[0]?.codigo} · ${items[0]?.materia} - ${items[0]?.docenteNombre || ''}`,
      esActaRegularizaciones: true,
      totalRegularizados: totalReg
    });
  }

  private fechaActualLocal(): string {
    const hoy = new Date();
    const pad = (valor: number) => String(valor).padStart(2, '0');
    return `${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}-${pad(hoy.getDate())}`;
  }

  private _mostrarToast(msg: string, _tipo?: string): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastMessage.set(msg);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
      this.toastTimer = undefined;
    }, 3500);
  }
}
