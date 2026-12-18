.PHONY: verify verify-asan check-boundaries

verify:
	python3 scripts/verify.py

verify-asan:
	python3 scripts/verify.py --asan

check-boundaries:
	python3 scripts/check_boundaries.py
