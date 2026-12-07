import 'package:flutter/material.dart';

class ServiceBrand extends StatelessWidget {
  final String name;
  final double width, height;
  const ServiceBrand(
      {super.key, required this.name, this.width = 92, this.height = 46});
  static const assets = {
    'Canal+': 'assets/images/canalplus.png',
    'EasyTV': 'assets/images/easytv.jpg',
    'StarTimes': 'assets/images/startimes.png',
    'DRTV': 'assets/images/drtv.png',
    'AzamTV': 'assets/images/azamtv.png',
  };
  @override
  Widget build(BuildContext context) {
    final asset = assets[name];
    return Semantics(
        label: name,
        image: true,
        child: Container(
          width: width,
          height: height,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: BoxDecoration(
              color:
                  name == 'StarTimes' ? const Color(0xFF15354A) : Colors.white,
              borderRadius: BorderRadius.circular(10)),
          child: asset == null
              ? const Icon(Icons.tv_rounded, color: Color(0xFF294C65))
              : Image.asset(asset,
                  fit: BoxFit.contain,
                  excludeFromSemantics: true,
                  errorBuilder: (_, __, ___) =>
                      const Icon(Icons.tv_rounded, color: Color(0xFF294C65))),
        ));
  }
}
