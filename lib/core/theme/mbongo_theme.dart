import 'package:flutter/material.dart';

class MbongoThemePalette {
  final String id;
  final String name;
  final String shortLabel;
  final String description;
  final Color shellTop;
  final Color shellBottom;
  final Color panel;
  final Color panelAlt;
  final Color accent;
  final Color accentStrong;
  final Color glow;
  final List<Color> bannerGradient;
  final List<Color> cardGradient;

  const MbongoThemePalette({
    required this.id,
    required this.name,
    required this.shortLabel,
    required this.description,
    required this.shellTop,
    required this.shellBottom,
    required this.panel,
    required this.panelAlt,
    required this.accent,
    required this.accentStrong,
    required this.glow,
    required this.bannerGradient,
    required this.cardGradient,
  });
}

class MbongoThemeController {
  static final ValueNotifier<String> selectedThemeId =
      ValueNotifier<String>('cadeco');
  static final ValueNotifier<bool> darkModeEnabled = ValueNotifier<bool>(true);

  static const List<MbongoThemePalette> palettes = [
    MbongoThemePalette(
      id: 'cadeco',
      name: 'Cadeco Bleu',
      shortLabel: 'Bleu',
      description: 'Bleu institutionnel, propre et rassurant.',
      shellTop: Color(0xFF101A26),
      shellBottom: Color(0xFF101A26),
      panel: Color(0xFF172432),
      panelAlt: Color(0xFF1D2D3D),
      accent: Color(0xFF9BC3E5),
      accentStrong: Color(0xFF28669E),
      glow: Color(0x0027B0FF),
      bannerGradient: [Color(0xFF1B4EAA), Color(0xFF0D2D65), Color(0xFF18A7F4)],
      cardGradient: [Color(0xFF173F64), Color(0xFF173F64)],
    ),
    MbongoThemePalette(
      id: 'fintech',
      name: 'Fintech Night',
      shortLabel: 'Night',
      description: 'Fond sombre intense avec accent rouge premium.',
      shellTop: Color(0xFF1A0808),
      shellBottom: Color(0xFF0D0303),
      panel: Color(0xFF1E0A0A),
      panelAlt: Color(0xFF240D0D),
      accent: Color(0xFFE63946),
      accentStrong: Color(0xFFC0152A),
      glow: Color(0x66E63946),
      bannerGradient: [Color(0xFF5C1010), Color(0xFF2A0505), Color(0xFFE63946)],
      cardGradient: [Color(0xFF4A0A0A), Color(0xFF200505)],
    ),
    MbongoThemePalette(
      id: 'royal',
      name: 'Royal Gold',
      shortLabel: 'Gold',
      description: 'Bleu profond avec accent or, style prestige.',
      shellTop: Color(0xFF101A39),
      shellBottom: Color(0xFF050B20),
      panel: Color(0xFF12224A),
      panelAlt: Color(0xFF141E45),
      accent: Color(0xFFF0B90B),
      accentStrong: Color(0xFF3478F6),
      glow: Color(0x66F0B90B),
      bannerGradient: [Color(0xFF1B3474), Color(0xFF0C1632), Color(0xFFF0B90B)],
      cardGradient: [Color(0xFF19346E), Color(0xFF0E1B3E)],
    ),
  ];

  static const List<MbongoThemePalette> lightPalettes = [
    MbongoThemePalette(
      id: 'cadeco',
      name: 'Cadeco Bleu',
      shortLabel: 'Jour',
      description: 'Version claire du bleu institutionnel MBONGO.',
      shellTop: Color(0xFFF4F6F8),
      shellBottom: Color(0xFFF4F6F8),
      panel: Color(0xFFFFFFFF),
      panelAlt: Color(0xFFFFFFFF),
      accent: Color(0xFF174B7E),
      accentStrong: Color(0xFF174B7E),
      glow: Color(0x331E63D6),
      bannerGradient: [Color(0xFF1B4EAA), Color(0xFF2D7CC1), Color(0xFF1FB7FF)],
      cardGradient: [Color(0xFF1B4EAA), Color(0xFF0F4EA8)],
    ),
    MbongoThemePalette(
      id: 'fintech',
      name: 'Fintech Light',
      shortLabel: 'Rouge',
      description: 'Version claire avec accent rouge vif.',
      shellTop: Color(0xFFFFF5F5),
      shellBottom: Color(0xFFFFECEC),
      panel: Color(0xFFFFFFFF),
      panelAlt: Color(0xFFFFFFFF),
      accent: Color(0xFFD32F2F),
      accentStrong: Color(0xFF9B0000),
      glow: Color(0x33D32F2F),
      bannerGradient: [Color(0xFF9B0000), Color(0xFFD32F2F), Color(0xFFEF5350)],
      cardGradient: [Color(0xFF9B0000), Color(0xFF7B0000)],
    ),
    MbongoThemePalette(
      id: 'royal',
      name: 'Royal Light',
      shortLabel: 'Or',
      description: 'Version claire prestige avec accent or.',
      shellTop: Color(0xFFFFFBF2),
      shellBottom: Color(0xFFF1F5FF),
      panel: Color(0xFFFFFFFF),
      panelAlt: Color(0xFFFFFFFF),
      accent: Color(0xFFD99A00),
      accentStrong: Color(0xFF1B4EAA),
      glow: Color(0x33F0B90B),
      bannerGradient: [Color(0xFF1B3474), Color(0xFF3478F6), Color(0xFFF0B90B)],
      cardGradient: [Color(0xFF1B3474), Color(0xFF132A63)],
    ),
  ];

  static MbongoThemePalette get current =>
      paletteById(selectedThemeId.value, darkMode: darkModeEnabled.value);

  static MbongoThemePalette paletteById(String id, {bool? darkMode}) {
    final source =
        (darkMode ?? darkModeEnabled.value) ? palettes : lightPalettes;
    return source.firstWhere(
      (palette) => palette.id == id,
      orElse: () => source.first,
    );
  }

  static void setTheme(String id) {
    selectedThemeId.value = id;
  }

  static void setDarkMode(bool value) {
    darkModeEnabled.value = value;
  }
}
