import 'package:flutter/material.dart';
import '../../models/service_item.dart';

class ServiceTile extends StatelessWidget {
  final ServiceItem item;
  final Color iconColor;
  final VoidCallback onTap;
  const ServiceTile(
      {super.key,
      required this.item,
      required this.iconColor,
      required this.onTap});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: colors.surface,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: BorderSide(color: colors.outlineVariant)),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: item.isSoon ? null : onTap,
        child: Padding(
            padding: const EdgeInsets.all(10),
            child:
                Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(item.icon, color: iconColor, size: 23),
              const SizedBox(height: 9),
              Text(item.title == 'Unites' ? 'Unités' : item.title,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                      color: colors.onSurface,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      height: 1.2)),
              if (item.isSoon)
                Text('Bientôt',
                    style: TextStyle(
                        color: colors.onSurfaceVariant, fontSize: 10)),
            ])),
      ),
    );
  }
}
