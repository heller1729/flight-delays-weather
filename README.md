# Snow and Cancelled Flights: US flights and weather, 2022 to 2024

Interactive data story for CS 5764 Information Visualization (Virginia Tech, Fall 2026).
Team: Deicers · Group 15 (Arjun Sivakumar, Pratham Jangra, Shin Shyang Kao).

## What is here

| Path | Contents |
|---|---|
| `index.html` | The page: story, airport and airline explorers, more views, about the data, takeaways |
| `css/style.css` | Layout and design |
| `js/util.js` | Shared helpers: colors, formats, tooltips, legends, bar shapes |
| `js/story.js` | The four story charts (claims A, B, C) |
| `js/airports.js` | Airport map, table and airport detail panel |
| `js/airlines.js` | Airline winter vs. summer view, one airline by month, airlines at one airport |
| `js/more.js` | Hub-by-month heatmap, carrier-adjusted funnel plot, national trend |
| `js/main.js` | Loads the data and starts each section |
| `data/*.json` | Pre-aggregated data built from the Part 2 clean file |
| `lib/` | D3 v7.9.0, topojson-client 3.1.0 (local copies) |
| `scripts/build_data.py` | Rebuilds `data/*.json` from `flights_weather.csv` |

## Run locally

The page loads its data with `fetch`, so open it through a web server, not as a file:

```
python -m http.server 8000
```

then visit http://localhost:8000.

## Rebuild the data

```
python scripts/build_data.py "<path to Dashboard Part 2>" data
```

The script prints a check of every headline number against the requirements document.

## Data sources

- U.S. Bureau of Transportation Statistics, Airline On-Time Statistics and Delay Causes.
- NOAA National Centers for Environmental Information, Global Summary of the Month, and the isd-history station list.
- US state outlines: us-atlas 3.0.1 (`data/states-10m.json`).
