#!/usr/bin/env bash
# FlareMo iOS 构建、归档、导出 .ipa 与上传脚本。
#
# 用法：
#   ./package-ios.sh simulator    # 编译 iOS Simulator Debug 产物（.app）
#   ./package-ios.sh archive      # 归档 Generic iOS Release (.xcarchive)；无证书时自动走 CODE_SIGNING_ALLOWED=NO 验证归档链路
#   ./package-ios.sh export-ipa   # 从已签名 .xcarchive 导出 .ipa（需要 DEVELOPMENT_TEAM 与有效发布证书/描述文件）
#   ./package-ios.sh upload       # 使用 App Store Connect API Key 上传 .ipa 到 TestFlight / App Store Connect
#
# 可选环境变量：
#   CONFIGURATION        默认 Release（simulator 模式默认 Debug）
#   IOS_SIMULATOR_NAME   模拟器名称，默认 "iPhone 17"
#   IOS_SIMULATOR_ID     模拟器 UDID（设置时优先于名称）
#   DEVELOPMENT_TEAM     Apple Developer Team ID（开启真机签名与导出必需）
#   EXPORT_METHOD        app-store-connect | ad-hoc | release-testing | development（默认 app-store-connect）
#   ALLOW_UNSIGNED       archive 模式下为 1 时允许无签名归档验证（未提供 DEVELOPMENT_TEAM 时默认自动回退并明确提示）
#   ASC_KEY_ID           App Store Connect API Key ID（upload 模式必需）
#   ASC_ISSUER_ID        App Store Connect Issuer ID（upload 模式必需）
#   ASC_KEY_PATH         AuthKey_<KEY_ID>.p8 路径（upload 模式必需）
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
APPLE_DIR="$REPO_ROOT/apps/apple"
PROJECT="$APPLE_DIR/FlareMo.xcodeproj"
SCHEME="FlareMo-iOS"
OUT_DIR="$REPO_ROOT/Temp/build/ios"
DERIVED_DATA="$REPO_ROOT/Temp/DerivedData-iOS"
ARCHIVE_PATH="$OUT_DIR/FlareMo-iOS.xcarchive"
EXPORT_DIR="$OUT_DIR/export"

MODE="${1:-archive}"
mkdir -p "$OUT_DIR"

has_signing_identity() {
    local count
    count="$(security find-identity -v -p codesigning 2>/dev/null | grep -c 'valid identities found' || true)"
    if security find-identity -v -p codesigning 2>/dev/null | grep -q '0 valid identities found'; then
        return 1
    fi
    [[ "$count" -gt 0 ]]
}

run_simulator() {
    local config="${CONFIGURATION:-Debug}"
    local destination
    if [[ -n "${IOS_SIMULATOR_ID:-}" ]]; then
        destination="platform=iOS Simulator,id=${IOS_SIMULATOR_ID}"
    else
        local sim_name="${IOS_SIMULATOR_NAME:-iPhone 17}"
        destination="platform=iOS Simulator,name=${sim_name}"
    fi
    echo "▸ 构建 iOS Simulator (${config}) → ${destination}"
    xcodebuild \
        -project "$PROJECT" \
        -scheme "$SCHEME" \
        -configuration "$config" \
        -destination "$destination" \
        -derivedDataPath "$DERIVED_DATA" \
        build

    local app_path="$DERIVED_DATA/Build/Products/${config}-iphonesimulator/FlareMo.app"
    echo "✓ Simulator 产物：$app_path"
}

run_archive() {
    local config="${CONFIGURATION:-Release}"
    rm -rf "$ARCHIVE_PATH"

    local sign_args=()
    local signed="no"
    if [[ -n "${DEVELOPMENT_TEAM:-}" ]] && has_signing_identity; then
        signed="yes"
        sign_args=(
            "DEVELOPMENT_TEAM=${DEVELOPMENT_TEAM}"
            "CODE_SIGN_STYLE=Automatic"
            "-allowProvisioningUpdates"
        )
        echo "▸ 归档 Generic iOS (${config} · 自动签名 Team=${DEVELOPMENT_TEAM})"
    else
        echo "⚠ 未检测到本机发布证书或 DEVELOPMENT_TEAM，将执行无签名归档链路验证（CODE_SIGNING_ALLOWED=NO）。"
        echo "  如需产出可上架/真机安装的已签名 .ipa，请提供："
        echo "    1. Apple Developer 证书（导入登录钥匙串）与 Provisioning Profile"
        echo "    2. DEVELOPMENT_TEAM=<10位TeamID>"
        echo "    3. 导出/上传还需 ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_PATH"
        sign_args=(
            "CODE_SIGNING_ALLOWED=NO"
            "CODE_SIGNING_REQUIRED=NO"
            "CODE_SIGN_IDENTITY="
            "DEVELOPMENT_TEAM="
        )
    fi

    xcodebuild \
        -project "$PROJECT" \
        -scheme "$SCHEME" \
        -configuration "$config" \
        -destination "generic/platform=iOS" \
        -derivedDataPath "$DERIVED_DATA" \
        -archivePath "$ARCHIVE_PATH" \
        "${sign_args[@]}" \
        archive

    echo "✓ 归档完成（signed=${signed}）：$ARCHIVE_PATH"
}

run_export_ipa() {
    if [[ ! -d "$ARCHIVE_PATH" ]]; then
        echo "✗ 未找到归档产物：$ARCHIVE_PATH，请先运行 ./package-ios.sh archive" >&2
        exit 1
    fi
    if [[ -z "${DEVELOPMENT_TEAM:-}" ]]; then
        echo "✗ 导出 .ipa 必须设置 DEVELOPMENT_TEAM 环境变量。" >&2
        exit 1
    fi
    if ! has_signing_identity; then
        echo "✗ 本机钥匙串无可用代码签名身份（security find-identity -v -p codesigning 为空）。" >&2
        exit 1
    fi

    local method="${EXPORT_METHOD:-app-store-connect}"
    local export_plist="$OUT_DIR/ExportOptions.plist"
    cat > "$export_plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key>
    <string>${method}</string>
    <key>teamID</key>
    <string>${DEVELOPMENT_TEAM}</string>
    <key>signingStyle</key>
    <string>automatic</string>
    <key>stripSwiftSymbols</key>
    <true/>
    <key>uploadSymbols</key>
    <true/>
</dict>
</plist>
PLIST

    rm -rf "$EXPORT_DIR"
    echo "▸ 导出 .ipa (method=${method})"
    xcodebuild \
        -exportArchive \
        -archivePath "$ARCHIVE_PATH" \
        -exportOptionsPlist "$export_plist" \
        -exportPath "$EXPORT_DIR" \
        -allowProvisioningUpdates

    echo "✓ IPA 导出目录：$EXPORT_DIR"
}

run_upload() {
    local ipa
    ipa="$(find "$EXPORT_DIR" -maxdepth 1 -name '*.ipa' | head -n 1 || true)"
    if [[ -z "$ipa" ]]; then
        echo "✗ 未找到 .ipa，请先运行 ./package-ios.sh export-ipa" >&2
        exit 1
    fi
    : "${ASC_KEY_ID:?请设置 ASC_KEY_ID}"
    : "${ASC_ISSUER_ID:?请设置 ASC_ISSUER_ID}"
    : "${ASC_KEY_PATH:?请设置 ASC_KEY_PATH（指向 AuthKey_<ID>.p8）}"
    if [[ ! -f "$ASC_KEY_PATH" ]]; then
        echo "✗ 找不到 App Store Connect 私钥文件：$ASC_KEY_PATH" >&2
        exit 1
    fi

    local key_dir
    key_dir="$(cd "$(dirname "$ASC_KEY_PATH")" && pwd)"
    echo "▸ 上传至 App Store Connect / TestFlight：$ipa"
    API_PRIVATE_KEYS_DIR="$key_dir" xcrun altool --upload-app \
        --type ios \
        --file "$ipa" \
        --apiKey "$ASC_KEY_ID" \
        --apiIssuer "$ASC_ISSUER_ID"
    echo "✓ 上传已提交"
}

case "$MODE" in
    simulator)  run_simulator ;;
    archive)    run_archive ;;
    export-ipa) run_export_ipa ;;
    upload)     run_upload ;;
    *)
        echo "未知模式：$MODE（支持 simulator | archive | export-ipa | upload）" >&2
        exit 2
        ;;
esac
