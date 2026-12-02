cmake_minimum_required(VERSION 3.8)

set(CMAKE_SYSTEM_NAME iOS)
set(APP_NAME "CocosGame"  CACHE STRING "Project Name")

project(${APP_NAME} CXX)

set(CC_PROJECT_DIR ${CMAKE_CURRENT_LIST_DIR})
set(CC_UI_RESOURCES)
set(CC_PROJ_SOURCES)
set(CC_ASSET_FILES)
set(CC_COMMON_SOURCES)
set(CC_ALL_SOURCES)

# Xcode 26's clang turns the engine's std::is_floating_point<half> specialization
# (external/sources/enoki/half.h) into a hard error; it is harmless there.
add_compile_options(-Wno-invalid-specialization)

include(${CC_PROJECT_DIR}/../common/CMakeLists.txt)
set(EXECUTABLE_NAME ${APP_NAME}-mobile)

# --- Kafa Tenisi additions --------------------------------------------------
# Native bridge (ads, StoreKit, review, share, room links): KtPlatform.mm.
list(APPEND CC_PROJ_SOURCES
    ${CC_PROJECT_DIR}/KtPlatform.h
    ${CC_PROJECT_DIR}/KtPlatform.mm
)
# Privacy manifest and the localized home-screen name / tracking prompt
# (Localization/*.lproj/InfoPlist.strings, written by tools/native-app-names.mjs).
file(GLOB KT_LPROJ_DIRS LIST_DIRECTORIES true ${CC_PROJECT_DIR}/Localization/*.lproj)
list(APPEND CC_UI_RESOURCES
    ${CC_PROJECT_DIR}/PrivacyInfo.xcprivacy
    ${KT_LPROJ_DIRS}
)
# ---------------------------------------------------------------------------

cc_ios_before_target(${EXECUTABLE_NAME})
add_executable(${EXECUTABLE_NAME} ${CC_ALL_SOURCES})
cc_ios_after_target(${EXECUTABLE_NAME})

# iPhone only (landscape game; iPads run it in iPhone mode), iOS 15+ (engine libs are built for 14.5) (App Tracking
# Transparency, review sheet in a scene; Google Mobile Ads needs 13+).
set_target_properties(${EXECUTABLE_NAME} PROPERTIES
    XCODE_ATTRIBUTE_TARGETED_DEVICE_FAMILY "1"
    XCODE_ATTRIBUTE_IPHONEOS_DEPLOYMENT_TARGET "15.0"
    XCODE_ATTRIBUTE_PRODUCT_BUNDLE_IDENTIFIER "com.kafatenisi.app"
    # App Store signing for Release, on this target only (CocoaPods targets take no
    # profile). The profile is the one fastlane sigh fetches: "com.kafatenisi.app AppStore".
    # fastlane's update_code_signing_settings cannot read this CMake-made project.
    # Google Mobile Ads has Swift inside; the game has none, so Xcode does not add
    # the Swift libraries by itself ("__swift_FORCE_LOAD_$_swiftCompatibility50" missing).
    XCODE_ATTRIBUTE_LIBRARY_SEARCH_PATHS "$(inherited) $(TOOLCHAIN_DIR)/usr/lib/swift/$(PLATFORM_NAME) $(TOOLCHAIN_DIR)/usr/lib/swift-5.0/$(PLATFORM_NAME) $(SDKROOT)/usr/lib/swift"
    XCODE_ATTRIBUTE_LD_RUNPATH_SEARCH_PATHS "$(inherited) /usr/lib/swift @executable_path/Frameworks"
    XCODE_ATTRIBUTE_ALWAYS_EMBED_SWIFT_STANDARD_LIBRARIES "NO"
    XCODE_ATTRIBUTE_SWIFT_VERSION "5.0"
    XCODE_ATTRIBUTE_DEVELOPMENT_TEAM "3X9H5TXF29"
    XCODE_ATTRIBUTE_CODE_SIGN_STYLE "Manual"
    XCODE_ATTRIBUTE_CODE_SIGN_IDENTITY[variant=Release] "Apple Distribution"
    XCODE_ATTRIBUTE_PROVISIONING_PROFILE_SPECIFIER[variant=Release] "com.kafatenisi.app AppStore"
)
# The Cocos template files use manual retain/release; only our bridge is ARC.
set_source_files_properties(${CC_PROJECT_DIR}/KtPlatform.mm PROPERTIES COMPILE_FLAGS "-fobjc-arc")

target_link_libraries(${EXECUTABLE_NAME}
    "-framework StoreKit"
    "-framework AppTrackingTransparency"
)
# (No -weak_framework AdSupport: Google Mobile Ads links it already, and the same
# framework weak + strong crashes Xcode 26's linker: "dylibToOrdinal" assertion.)

# The engine forces Apple's classic linker (-Wl,-ld_classic) for an early Xcode 15
# bug. On Xcode 26 that classic linker is deprecated and crashes on this app
# ("dylibToOrdinal" assertion); the new linker has long fixed the original bug.
get_target_property(KT_ENGINE_LINK_OPTIONS ${ENGINE_NAME} INTERFACE_LINK_OPTIONS)
if(KT_ENGINE_LINK_OPTIONS)
    list(REMOVE_ITEM KT_ENGINE_LINK_OPTIONS "-Wl,-ld_classic")
    set_target_properties(${ENGINE_NAME} PROPERTIES INTERFACE_LINK_OPTIONS "${KT_ENGINE_LINK_OPTIONS}")
endif()
