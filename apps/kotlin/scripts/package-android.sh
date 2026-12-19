#!/usr/bin/env bash
set -euo pipefail

# FlareMo Android 发布构建脚本
#
# 功能：
#   1. 跑全套单元测试（:core-model / :core-db / :core-network / :core-sync / :shared-ui / :androidApp）
#      并验证 :desktopApp:compileKotlin（防止破坏共享 Compose Multiplatform 桌面端）。
#   2. 执行 R8 混淆与资源裁剪，同时产出 Release APK（:androidApp:assembleRelease）
#      与 Google Play AAB（:androidApp:bundleRelease）。
#   3. 支持通过环境变量注入正式发布签名，严禁将私钥或 keystore 提交进仓库：
#        FLAREMO_KEYSTORE_PATH      Release keystore 文件路径（.jks / .keystore）
#        FLAREMO_KEYSTORE_PASSWORD  Keystore 密码
#        FLAREMO_KEY_ALIAS          Key Alias
#        FLAREMO_KEY_PASSWORD       Key 密码
#
# 用法：
#   ./scripts/package-android.sh
#   ./scripts/package-android.sh --sign-with-debug
#   ./scripts/package-android.sh --version-code 2 --version-name 0.33.1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KOTLIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

RUN_TESTS=1
SIGN_WITH_DEBUG=0
VERSION_CODE=""
VERSION_NAME=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-tests)
      RUN_TESTS=0
      shift
      ;;
    --sign-with-debug)
      SIGN_WITH_DEBUG=1
      shift
      ;;
    --version-code)
      VERSION_CODE="${2:-}"
      shift 2
      ;;
    --version-name)
      VERSION_NAME="${2:-}"
      shift 2
      ;;
    -h|--help)
      sed -n '3,23p' "$0"
      exit 0
      ;;
    *)
      echo "未知参数: $1" >&2
      exit 2
      ;;
  esac
done

cd "$KOTLIN_DIR"

GRADLE_ARGS=("--console=plain")
if [[ -n "$VERSION_CODE" ]]; then
  GRADLE_ARGS+=("-Pflaremo.versionCode=$VERSION_CODE")
fi
if [[ -n "$VERSION_NAME" ]]; then
  GRADLE_ARGS+=("-Pflaremo.versionName=$VERSION_NAME")
fi

HAS_RELEASE_SIGNING=0
if [[ -n "${FLAREMO_KEYSTORE_PATH:-}" && -f "${FLAREMO_KEYSTORE_PATH:-}" && -n "${FLAREMO_KEYSTORE_PASSWORD:-}" && -n "${FLAREMO_KEY_ALIAS:-}" && -n "${FLAREMO_KEY_PASSWORD:-}" ]]; then
  HAS_RELEASE_SIGNING=1
elif [[ -f "$KOTLIN_DIR/keystore.properties" ]]; then
  HAS_RELEASE_SIGNING=1
fi

if [[ "$HAS_RELEASE_SIGNING" -eq 1 ]]; then
  echo "[FlareMo] 检测到正式 Release 签名配置，将产出已签名 Release APK & AAB。"
elif [[ "$SIGN_WITH_DEBUG" -eq 1 ]]; then
  echo "[FlareMo] 未检测到正式签名，使用本地 debug keystore 临时签名 Release（仅用于 R8 真机/模拟器验证）。"
  GRADLE_ARGS+=("-Pflaremo.releaseSignWithDebug=true")
else
  echo "[FlareMo] 未检测到正式 Release 签名环境变量，将构建未签名 R8 Release APK & AAB。"
  echo "[FlareMo] 正式发布请注入：FLAREMO_KEYSTORE_PATH / FLAREMO_KEYSTORE_PASSWORD / FLAREMO_KEY_ALIAS / FLAREMO_KEY_PASSWORD"
fi

if [[ "$RUN_TESTS" -eq 1 ]]; then
  echo "[FlareMo] 1/2 运行全部单元测试与桌面共享目标编译检查..."
  ./gradlew test desktopTest :desktopApp:compileKotlin "${GRADLE_ARGS[@]}"
fi

echo "[FlareMo] 2/2 构建 R8 Release APK 与 Play AAB..."
./gradlew :androidApp:assembleRelease :androidApp:bundleRelease "${GRADLE_ARGS[@]}"

APK_DIR="$KOTLIN_DIR/androidApp/build/outputs/apk/release"
AAB_DIR="$KOTLIN_DIR/androidApp/build/outputs/bundle/release"

APK_PATH=""
if [[ -f "$APK_DIR/androidApp-release.apk" ]]; then
  APK_PATH="$APK_DIR/androidApp-release.apk"
elif [[ -f "$APK_DIR/androidApp-release-unsigned.apk" ]]; then
  APK_PATH="$APK_DIR/androidApp-release-unsigned.apk"
fi

AAB_PATH="$AAB_DIR/androidApp-release.aab"

if [[ -z "$APK_PATH" || ! -f "$APK_PATH" ]]; then
  echo "[FlareMo] 错误：未找到 Release APK 产物（$APK_DIR）" >&2
  exit 1
fi
if [[ ! -f "$AAB_PATH" ]]; then
  echo "[FlareMo] 错误：未找到 Release AAB 产物（$AAB_PATH）" >&2
  exit 1
fi

echo ""
echo "[FlareMo] Android Release 构建完成："
echo "  APK: $APK_PATH ($(du -h "$APK_PATH" | awk '{print $1}'))"
echo "  AAB: $AAB_PATH ($(du -h "$AAB_PATH" | awk '{print $1}'))"
if [[ "$HAS_RELEASE_SIGNING" -eq 0 ]]; then
  echo "  签名状态: 未配置正式 keystore（正式上架前请通过环境变量注入 keystore 凭据）"
else
  echo "  签名状态: 已使用正式 keystore 签名"
fi
