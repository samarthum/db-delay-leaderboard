import sys, duckdb
a, b = sys.argv[1], sys.argv[2]; c = duckdb.connect()
sa = c.execute(f"DESCRIBE SELECT * FROM '{a}'").fetchall(); sb = c.execute(f"DESCRIBE SELECT * FROM '{b}'").fetchall()
print("schema identical:", sa == sb)
na, nb = (c.execute(f"SELECT count(*) FROM '{x}'").fetchone()[0] for x in (a, b))
d1 = c.execute(f"SELECT count(*) FROM (SELECT * FROM '{a}' EXCEPT ALL SELECT * FROM '{b}')").fetchone()[0]
d2 = c.execute(f"SELECT count(*) FROM (SELECT * FROM '{b}' EXCEPT ALL SELECT * FROM '{a}')").fetchone()[0]
print(f"rows {na:_} vs {nb:_}; only-in-first {d1}, only-in-second {d2}")
print("IDENTICAL" if sa == sb and d1 == d2 == 0 and na == nb else "DIFFERENT")
