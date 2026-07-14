from cleaner import analyze_data, clean_data

# Analyze dataset
result = analyze_data("sample.csv")

print("Dataset Analysis:")
print(result)

# Clean dataset
cleaned_df = clean_data("sample.csv")

print("\nCleaned Dataset:")
print(cleaned_df)