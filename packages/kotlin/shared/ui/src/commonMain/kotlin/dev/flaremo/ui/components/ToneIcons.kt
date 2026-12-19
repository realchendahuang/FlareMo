package dev.flaremo.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.flaremo.ui.theme.FlareMoDarkColors
import dev.flaremo.ui.theme.FlareMoTheme

/**
 * FlareMo 品牌印记（与 `apps/web/public/brand/flaremo-app-icon-512.png` 一致）：
 * 开口圆角方框 + 右上角四角星火。
 */
@Composable
fun FlareMoBrandMark(
    modifier: Modifier = Modifier,
    size: Dp = 24.dp,
    withDarkBackdrop: Boolean = true,
) {
    val base = FlareMoTheme.colors
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height

        if (withDarkBackdrop) {
            drawRoundRect(
                color = FlareMoDarkColors.surface,
                cornerRadius = CornerRadius(w * 0.24f, h * 0.24f),
            )
        }

        val gradient = Brush.linearGradient(
            colors = listOf(base.brandCoral, base.brand500, base.brand400),
            start = Offset(w * 0.15f, h * 0.85f),
            end = Offset(w * 0.85f, h * 0.15f),
        )

        val pad = w * 0.22f
        val stroke = w * 0.095f
        val left = pad
        val top = pad + h * 0.04f
        val right = w - pad - w * 0.04f
        val bottom = h - pad
        val r = w * 0.16f

        val framePath = Path().apply {
            moveTo(w * 0.54f, top)
            lineTo(left + r, top)
            quadraticTo(left, top, left, top + r)
            lineTo(left, bottom - r)
            quadraticTo(left, bottom, left + r, bottom)
            lineTo(right - r, bottom)
            quadraticTo(right, bottom, right, bottom - r)
            lineTo(right, h * 0.49f)
        }
        drawPath(
            path = framePath,
            brush = gradient,
            style = Stroke(width = stroke, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )

        val cx = w * 0.72f
        val cy = h * 0.28f
        val arm = w * 0.115f
        val inner = arm * 0.34f
        val star = Path().apply {
            moveTo(cx, cy - arm)
            quadraticTo(cx + inner, cy - inner, cx + arm, cy)
            quadraticTo(cx + inner, cy + inner, cx, cy + arm)
            quadraticTo(cx - inner, cy + inner, cx - arm, cy)
            quadraticTo(cx - inner, cy - inner, cx, cy - arm)
            close()
        }
        drawPath(path = star, brush = gradient)
    }
}

enum class ToneIconKind {
    TIMELINE,
    REVIEW,
    SETTINGS,
    SEARCH,
    BACK,
    CHEVRON_RIGHT,
    CLOSE,
    EXPAND,
    SEND,
    MORE,
    PIN,
    ARCHIVE,
    TRASH,
    EDIT,
    COPY,
    COMMENT,
    SYNC,
    CHECK,
    PLUS,
    TAG,
    EXTERNAL,
}

@Composable
fun ToneIcon(
    kind: ToneIconKind,
    tint: Color,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val stroke = Stroke(
            width = (w * 0.085f).coerceAtLeast(1.5f),
            cap = StrokeCap.Round,
            join = StrokeJoin.Round,
        )
        when (kind) {
            ToneIconKind.TIMELINE -> {
                drawLine(tint, Offset(w * 0.18f, h * 0.26f), Offset(w * 0.82f, h * 0.26f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.18f, h * 0.50f), Offset(w * 0.82f, h * 0.50f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.18f, h * 0.74f), Offset(w * 0.58f, h * 0.74f), stroke.width, StrokeCap.Round)
            }
            ToneIconKind.REVIEW -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.14f)
                    quadraticTo(w * 0.56f, h * 0.44f, w * 0.86f, h * 0.50f)
                    quadraticTo(w * 0.56f, h * 0.56f, w * 0.50f, h * 0.86f)
                    quadraticTo(w * 0.44f, h * 0.56f, w * 0.14f, h * 0.50f)
                    quadraticTo(w * 0.44f, h * 0.44f, w * 0.50f, h * 0.14f)
                    close()
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.SETTINGS -> {
                drawLine(tint, Offset(w * 0.16f, h * 0.30f), Offset(w * 0.84f, h * 0.30f), stroke.width, StrokeCap.Round)
                drawCircle(tint, radius = w * 0.09f, center = Offset(w * 0.36f, h * 0.30f))
                drawLine(tint, Offset(w * 0.16f, h * 0.70f), Offset(w * 0.84f, h * 0.70f), stroke.width, StrokeCap.Round)
                drawCircle(tint, radius = w * 0.09f, center = Offset(w * 0.64f, h * 0.70f))
            }
            ToneIconKind.SEARCH -> {
                drawCircle(tint, radius = w * 0.27f, center = Offset(w * 0.45f, h * 0.45f), style = stroke)
                drawLine(tint, Offset(w * 0.65f, h * 0.65f), Offset(w * 0.84f, h * 0.84f), stroke.width, StrokeCap.Round)
            }
            ToneIconKind.BACK -> {
                val p = Path().apply {
                    moveTo(w * 0.62f, h * 0.22f)
                    lineTo(w * 0.34f, h * 0.50f)
                    lineTo(w * 0.62f, h * 0.78f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.CHEVRON_RIGHT -> {
                val p = Path().apply {
                    moveTo(w * 0.38f, h * 0.24f)
                    lineTo(w * 0.64f, h * 0.50f)
                    lineTo(w * 0.38f, h * 0.76f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.CLOSE -> {
                drawLine(tint, Offset(w * 0.26f, h * 0.26f), Offset(w * 0.74f, h * 0.74f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.74f, h * 0.26f), Offset(w * 0.26f, h * 0.74f), stroke.width, StrokeCap.Round)
            }
            ToneIconKind.EXPAND -> {
                val p = Path().apply {
                    moveTo(w * 0.56f, h * 0.20f)
                    lineTo(w * 0.80f, h * 0.20f)
                    lineTo(w * 0.80f, h * 0.44f)
                    moveTo(w * 0.80f, h * 0.20f)
                    lineTo(w * 0.52f, h * 0.48f)
                    moveTo(w * 0.44f, h * 0.80f)
                    lineTo(w * 0.20f, h * 0.80f)
                    lineTo(w * 0.20f, h * 0.56f)
                    moveTo(w * 0.20f, h * 0.80f)
                    lineTo(w * 0.48f, h * 0.52f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.SEND -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.78f)
                    lineTo(w * 0.50f, h * 0.22f)
                    moveTo(w * 0.28f, h * 0.44f)
                    lineTo(w * 0.50f, h * 0.22f)
                    lineTo(w * 0.72f, h * 0.44f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.MORE -> {
                val r = w * 0.065f
                drawCircle(tint, r, Offset(w * 0.24f, h * 0.50f))
                drawCircle(tint, r, Offset(w * 0.50f, h * 0.50f))
                drawCircle(tint, r, Offset(w * 0.76f, h * 0.50f))
            }
            ToneIconKind.PIN -> {
                val p = Path().apply {
                    moveTo(w * 0.34f, h * 0.20f)
                    lineTo(w * 0.66f, h * 0.20f)
                    lineTo(w * 0.62f, h * 0.48f)
                    lineTo(w * 0.74f, h * 0.58f)
                    lineTo(w * 0.26f, h * 0.58f)
                    lineTo(w * 0.38f, h * 0.48f)
                    close()
                    moveTo(w * 0.50f, h * 0.58f)
                    lineTo(w * 0.50f, h * 0.84f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.ARCHIVE -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.16f, h * 0.20f),
                    size = Size(w * 0.68f, h * 0.18f),
                    cornerRadius = CornerRadius(w * 0.05f, w * 0.05f),
                    style = stroke,
                )
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.22f, h * 0.38f),
                    size = Size(w * 0.56f, h * 0.42f),
                    cornerRadius = CornerRadius(w * 0.06f, w * 0.06f),
                    style = stroke,
                )
                drawLine(tint, Offset(w * 0.40f, h * 0.56f), Offset(w * 0.60f, h * 0.56f), stroke.width, StrokeCap.Round)
            }
            ToneIconKind.TRASH -> {
                drawLine(tint, Offset(w * 0.20f, h * 0.28f), Offset(w * 0.80f, h * 0.28f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.38f, h * 0.18f), Offset(w * 0.62f, h * 0.18f), stroke.width, StrokeCap.Round)
                val p = Path().apply {
                    moveTo(w * 0.28f, h * 0.28f)
                    lineTo(w * 0.32f, h * 0.80f)
                    lineTo(w * 0.68f, h * 0.80f)
                    lineTo(w * 0.72f, h * 0.28f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.EDIT -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.78f)
                    lineTo(w * 0.28f, h * 0.56f)
                    lineTo(w * 0.66f, h * 0.18f)
                    lineTo(w * 0.82f, h * 0.34f)
                    lineTo(w * 0.44f, h * 0.72f)
                    close()
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.COPY -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.34f, h * 0.34f),
                    size = Size(w * 0.46f, h * 0.48f),
                    cornerRadius = CornerRadius(w * 0.08f, w * 0.08f),
                    style = stroke,
                )
                val p = Path().apply {
                    moveTo(w * 0.64f, h * 0.34f)
                    lineTo(w * 0.64f, h * 0.22f)
                    lineTo(w * 0.22f, h * 0.22f)
                    lineTo(w * 0.22f, h * 0.66f)
                    lineTo(w * 0.34f, h * 0.66f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.COMMENT -> {
                val p = Path().apply {
                    moveTo(w * 0.20f, h * 0.24f)
                    lineTo(w * 0.80f, h * 0.24f)
                    lineTo(w * 0.80f, h * 0.66f)
                    lineTo(w * 0.44f, h * 0.66f)
                    lineTo(w * 0.26f, h * 0.80f)
                    lineTo(w * 0.26f, h * 0.66f)
                    lineTo(w * 0.20f, h * 0.66f)
                    close()
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.SYNC -> {
                drawArc(
                    color = tint,
                    startAngle = -55f,
                    sweepAngle = 210f,
                    useCenter = false,
                    topLeft = Offset(w * 0.20f, h * 0.20f),
                    size = Size(w * 0.60f, h * 0.60f),
                    style = stroke,
                )
                val arrow = Path().apply {
                    moveTo(w * 0.62f, h * 0.18f)
                    lineTo(w * 0.74f, h * 0.28f)
                    lineTo(w * 0.58f, h * 0.34f)
                }
                drawPath(arrow, color = tint, style = stroke)
            }
            ToneIconKind.CHECK -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.52f)
                    lineTo(w * 0.42f, h * 0.72f)
                    lineTo(w * 0.78f, h * 0.30f)
                }
                drawPath(p, color = tint, style = stroke)
            }
            ToneIconKind.PLUS -> {
                drawLine(tint, Offset(w * 0.50f, h * 0.22f), Offset(w * 0.50f, h * 0.78f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.22f, h * 0.50f), Offset(w * 0.78f, h * 0.50f), stroke.width, StrokeCap.Round)
            }
            ToneIconKind.TAG -> {
                drawLine(tint, Offset(w * 0.36f, h * 0.20f), Offset(w * 0.30f, h * 0.80f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.68f, h * 0.20f), Offset(w * 0.62f, h * 0.80f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.20f, h * 0.38f), Offset(w * 0.80f, h * 0.38f), stroke.width, StrokeCap.Round)
                drawLine(tint, Offset(w * 0.18f, h * 0.62f), Offset(w * 0.78f, h * 0.62f), stroke.width, StrokeCap.Round)
            }
            ToneIconKind.EXTERNAL -> {
                val p = Path().apply {
                    moveTo(w * 0.54f, h * 0.20f)
                    lineTo(w * 0.80f, h * 0.20f)
                    lineTo(w * 0.80f, h * 0.46f)
                    moveTo(w * 0.80f, h * 0.20f)
                    lineTo(w * 0.44f, h * 0.56f)
                    moveTo(w * 0.72f, h * 0.60f)
                    lineTo(w * 0.72f, h * 0.80f)
                    lineTo(w * 0.20f, h * 0.80f)
                    lineTo(w * 0.20f, h * 0.28f)
                    lineTo(w * 0.40f, h * 0.28f)
                }
                drawPath(p, color = tint, style = stroke)
            }
        }
    }
}
