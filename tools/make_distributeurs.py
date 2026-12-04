"""Produit data/distributeurs.json : distributeurs automatiques de France (pizza, pain, produits fermiers, boissons…).
Source : GlobalVendingSpot, d'après OpenStreetMap (© contributeurs OpenStreetMap, licence ODbL), import mensuel.
Leur fichier n'autorise pas la lecture depuis un navigateur (pas d'en-tête CORS) : on en garde une copie compacte.
Usage (depuis la racine du projet) :
  curl -o distributeurs-osm-fr.geojson https://globalvendingspot.com/fr/carte-distributeurs/donnees/distributeurs-osm-fr.geojson
  python3 tools/make_distributeurs.py distributeurs-osm-fr.geojson"""
import json, sys

src = json.load(open(sys.argv[1], encoding='utf-8'))
out, date = [], ''
for f in src['features']:
    p = f['properties']
    lon, lat = f['geometry']['coordinates'][:2]
    out.append([round(lat, 5), round(lon, 5), p.get('kind') or 'other_products', p.get('commune') or '', p.get('osm_ref') or ''])
    date = max(date, (p.get('osm_data_at') or '')[:10])
out.sort()
json.dump({'source': 'GlobalVendingSpot d’après OpenStreetMap (ODbL), données du ' + date, 'd': out},
          open('data/distributeurs.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('ok', len(out), 'distributeurs', date)
