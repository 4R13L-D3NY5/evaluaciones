package com.xpertiflow.evaluaciones.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "sea_configuracion_evaluaciones")
@Getter
@Setter
@NoArgsConstructor
public class ConfiguracionEvaluaciones {

    @Id
    private Short id;

    @Column(name = "ratio_estudiantes_por_variante", nullable = false)
    private Integer ratioEstudiantesPorVariante;

    @Column(name = "duracion_examen_virtual_minutos", nullable = false)
    private Integer duracionExamenVirtualMinutos;

    @Column(name = "cuenta_regresiva_inicio_virtual_segundos", nullable = false)
    private Integer cuentaRegresivaInicioVirtualSegundos;

    @Column(name = "formato_hoja", nullable = false, length = 100)
    private String formatoHoja;

    @Column(name = "tipo_letra", nullable = false, length = 100)
    private String tipoLetra;

    @Column(name = "tamano_letra_pt", nullable = false)
    private Integer tamanoLetraPt;

    @Column(name = "espaciado_leading", nullable = false, length = 100)
    private String espaciadoLeading;

    @Column(name = "estructura_preguntas_json", nullable = false, columnDefinition = "TEXT")
    private String estructuraPreguntasJson;

    @Column(name = "minutos_antes_entrega", nullable = false)
    private Integer minutosAntesEntrega;

    @Column(name = "horas_antes_generacion", nullable = false)
    private Integer horasAntesGeneracion;

    @Column(name = "horas_post_patron", nullable = false)
    private Integer horasPostPatron;

    @Column(name = "horas_antes_lista", nullable = false)
    private Integer horasAntesLista;

    @Column(name = "horas_candado_72", nullable = false)
    private Integer horasCandado72;

    @Column(name = "minutos_minimos_devolucion", nullable = false)
    private Integer minutosMinimosDevolucion;

    @Column(name = "examen_en_curso", nullable = false, length = 255)
    private String examenEnCurso = "1ER_PARCIAL";

    @Column(name = "validar_cuotas_grupos", nullable = false)
    private Boolean validarCuotasGrupos = true;

    @Column(name = "validar_habilitacion_alumnos", nullable = false)
    private Boolean validarHabilitacionAlumnos = true;

    @Column(name = "permitir_director_edicion_roles", nullable = false)
    private Boolean permitirDirectorEdicionRoles = true;

    @Column(name = "permitir_director_segunda_instancia")
    private Boolean permitirDirectorSegundaInstancia = true;

    @Column(name = "periodo_evaluacion_docente_abierto", nullable = false)
    private Boolean periodoEvaluacionDocenteAbierto = true;

    @Column(name = "validacion_director_carrera_habilitada", nullable = false)
    private Boolean validacionDirectorCarreraHabilitada = true;

    @Column(name = "validacion_director_academico_habilitada", nullable = false)
    private Boolean validacionDirectorAcademicoHabilitada = true;

    @Column(name = "actualizado_en", nullable = false)
    private LocalDateTime actualizadoEn;

    @Column(name = "actualizado_por", nullable = false, length = 100)
    private String actualizadoPor;
}
