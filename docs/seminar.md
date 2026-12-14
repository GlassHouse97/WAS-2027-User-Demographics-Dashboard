# Python exercise for the Winter Analytics Summit

**Which countries appear when we filter for analytics roles with fewer than three years of experience in Asia?** Use the fictional registrations so the group can reproduce the result without handling ticket records.

## 1. Get a baseline

After [setting up Python](../README.md#refresh-from-a-new-ticket-export), open a Python prompt in the repository root with `.\.venv\Scripts\python.exe` on Windows. Run the following code.

```python
from collections import Counter
from dashboard.summary import sample_tickets, summarize
from dashboard.tickets import COUNTRIES, band

tickets = sample_tickets()
print(len(tickets))
print(summarize(tickets)["experience"])
```

The generator uses a fixed seed. Everyone starts with the same 350 fictional registrations.

## 2. Build the filter

```python
def matches(ticket):
    return (
        COUNTRIES[ticket.country]["region"] == "Asia"
        and ticket.role == "Analytics & data"
        and band(ticket.years) == "0–2 years"
    )

selected = [ticket for ticket in tickets if matches(ticket)]
counts = Counter(COUNTRIES[t.country]["name"] for t in selected)
print(len(selected), "matches")
for country, count in counts.most_common():
    print(f"{country:<20} {count:>3}  {count/len(selected):.1%}")
assert sum(counts.values()) == len(selected)
```

## 3. Check the dashboard

Open `public/index.html`, switch on **Sample data** and choose **Asia**, **Analytics & data** and **0–2 years**. Compare the match count with Python. The map keeps countries outside Asia visible for comparison. The code above calculates shares within Asia. Turn off the region filter in both versions to compare the full map percentages.

For a second exercise, change the experience selection to **10+ years**. Which countries remain? What should a chart show when no one matches? Try **Education & students** with that range. In this sample the generator assigns everyone in that group fewer than four years. That pattern comes from a coding choice and says nothing about real students or educators.
