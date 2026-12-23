"""Arena coordinates and UTC offsets (standard time) for travel features."""
from math import asin, cos, radians, sin, sqrt

ARENAS = {  # abbreviation: (latitude, longitude, standard UTC offset)
    "ANA": (33.81, -117.88, -8), "ARI": (33.45, -111.93, -7), "BOS": (42.37, -71.06, -5), "BUF": (42.88, -78.88, -5),
    "CGY": (51.04, -114.05, -7), "CAR": (35.80, -78.72, -5), "CHI": (41.88, -87.67, -6), "COL": (39.75, -105.01, -7),
    "CBJ": (39.97, -83.01, -5), "DAL": (32.79, -96.81, -6), "DET": (42.34, -83.06, -5), "EDM": (53.55, -113.50, -7),
    "FLA": (26.16, -80.33, -5), "LAK": (34.04, -118.27, -8), "MIN": (44.94, -93.10, -6), "MTL": (45.50, -73.57, -5),
    "NSH": (36.16, -86.78, -6), "NJD": (40.73, -74.17, -5), "NYI": (40.72, -73.73, -5), "NYR": (40.75, -73.99, -5),
    "OTT": (45.30, -75.93, -5), "PHI": (39.90, -75.17, -5), "PIT": (40.44, -79.99, -5), "SJS": (37.33, -121.90, -8),
    "SEA": (47.62, -122.35, -8), "STL": (38.63, -90.20, -6), "TBL": (27.94, -82.45, -5), "TOR": (43.64, -79.38, -5),
    "UTA": (40.77, -111.90, -7), "VAN": (49.28, -123.11, -8), "VGK": (36.10, -115.18, -8), "WSH": (38.90, -77.02, -5),
    "WPG": (49.89, -97.14, -6)}


def kilometres(a: str, b: str) -> float:
    if a == b or a not in ARENAS or b not in ARENAS:
        return 0.0
    (la1, lo1, _), (la2, lo2, _) = ARENAS[a], ARENAS[b]
    la1, lo1, la2, lo2 = map(radians, (la1, lo1, la2, lo2))
    h = sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2
    return 12742 * asin(sqrt(h))


def zones(a: str, b: str) -> int:
    return abs(ARENAS[a][2] - ARENAS[b][2]) if a in ARENAS and b in ARENAS else 0
