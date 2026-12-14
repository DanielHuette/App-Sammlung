import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:repocity_scan/export/pdf_export.dart';
import 'package:share_plus/share_plus.dart';
import 'package:repocity_scan/scan/corners.dart';
import 'package:repocity_scan/scan/raster.dart';
import 'package:repocity_scan/screens/edit_screen.dart';
import 'package:repocity_scan/screens/sheets.dart';
import 'package:repocity_scan/ui/style.dart';

Future<void> loadFonts() async {
  final families = {
    'Archivo': ['Archivo-Regular.ttf', 'Archivo-SemiBold.ttf', 'Archivo-ExtraBold.ttf'],
    'Syncopate': ['Syncopate-Bold.ttf'],
  };
  for (final family in families.entries) {
    final loader = FontLoader(family.key);
    for (final file in family.value) {
      loader.addFont(Future.value(ByteData.sublistView(File('assets/schrift/$file').readAsBytesSync())));
    }
    await loader.load();
  }
}

Widget frame(Widget child) => MaterialApp(theme: buildTheme(), debugShowCheckedModeBanner: false, home: child);

void main() {
  setUpAll(loadFonts);

  testWidgets('pressing a plastic button runs its action once', (tester) async {
    var taps = 0;
    await tester.pumpWidget(frame(Scaffold(body: Center(child: PlasticButton(onTap: () => taps++, child: const Text('Kamera'))))));
    await tester.tap(find.text('Kamera'));
    await tester.pumpAndSettle();
    expect(taps, 1);
  });

  testWidgets('send sheet marks providers whose limit the PDF exceeds', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    await tester.pumpWidget(frame(Scaffold(
      backgroundColor: Palette.night,
      body: Align(
        alignment: Alignment.bottomCenter,
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: SendSheet(file: XFile('Scan.pdf', name: 'Scan.pdf'), bytes: 16 * bytesPerMegabyte, pages: 9, level: QualityLevel.high),
        ),
      ),
    )));
    Icon markOf(String provider) => tester.widget<Icon>(find.descendant(
          of: find.ancestor(of: find.text(provider), matching: find.byType(Row)).first,
          matching: find.byType(Icon),
        ));
    expect(markOf('GMX').icon, Icons.close);
    expect(markOf('T-Online').icon, Icons.check);
    await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/senden.png'));
  });

  testWidgets('edit screen shows the page with its four corner handles', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    final photo = decodePhoto(File('test/fixtures/beleg.jpg').readAsBytesSync());
    final page = ScannedPage(source: photo, corners: detectPageCorners(photo));
    await tester.runAsync(() async {
      await tester.pumpWidget(frame(EditScreen(page: page, pageNumber: 1)));
      await Future<void>.delayed(const Duration(seconds: 2));
    });
    await tester.pump();
    expect(find.text('Übernehmen'), findsOneWidget);
    await expectLater(find.byType(EditScreen), matchesGoldenFile('goldens/zuschneiden.png'));
  });
}
