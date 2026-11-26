"""Pull the INSEE measures we need out of the 92M-row 'dossier complet' (long format)
into a wide table, one row per geography (communes, AAV, départements, France).

Output: build/insee_wide.parquet  (index: GEO_OBJECT, GEO)
"""
import os
import pandas as pd
import pyarrow.parquet as pq

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, BUILD = os.path.join(ROOT, "raw"), os.path.join(ROOT, "build")
os.makedirs(BUILD, exist_ok=True)

# (DS, TAB_MEASURE) -> short column name.  Latest TIME_PERIOD is used unless a year is given.
M = {
    ("DS_RP_POPULATION_PRINC", "POP"): "pop",
    ("DS_RP_POPULATION_PRINC", "POP_AGE_Y_LT15"): "pop_lt15",
    ("DS_RP_POPULATION_PRINC", "POP_AGE_Y15T24"): "pop_15_24",
    ("DS_RP_POPULATION_PRINC", "POP_AGE_Y65T79"): "pop_65_79",
    ("DS_RP_POPULATION_PRINC", "POP_AGE_Y_GE80"): "pop_80p",
    ("DS_RP_SERIE_HISTORIQUE", "SUP"): "area_km2",
    ("DS_RP_EMPLOI_LR_PRINC", "POP_EMPSTA_ENQ_1T2_AGE_Y15T64"): "actifs",
    ("DS_RP_EMPLOI_LR_PRINC", "POP_EMPSTA_ENQ_2_AGE_Y15T64"): "chomeurs",
    ("DS_RP_EMPLOI_LR_PRINC", "POP_EMPSTA_ENQ_1_AGE_Y_GE15"): "actifs_occ",
    ("DS_RP_EMPLOI_LR_PRINC", "POP_EMPSTA_ENQ_33_AGE_Y15T64"): "etudiants_res",
    ("DS_RP_DIPLOMES_PRINC", "POP"): "pop_nonscol",
    ("DS_RP_DIPLOMES_PRINC", "POP_EDUC_001T100_RP"): "dip_none",
    ("DS_RP_DIPLOMES_PRINC", "POP_EDUC_350T351_RP"): "dip_bac",
    ("DS_RP_DIPLOMES_PRINC", "POP_EDUC_500_RP"): "dip_bac2",
    ("DS_RP_DIPLOMES_PRINC", "POP_EDUC_600_RP"): "dip_bac3",
    ("DS_RP_DIPLOMES_PRINC", "POP_EDUC_700_RP"): "dip_bac5",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP"): "jobs",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_PCS_1"): "pcs_agri",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_PCS_2"): "pcs_artisan",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_PCS_3"): "pcs_cadre",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_PCS_4"): "pcs_inter",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_PCS_5"): "pcs_employe",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_PCS_6"): "pcs_ouvrier",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_EMP_ACTIVITY_AZ"): "jobs_agri",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_EMP_ACTIVITY_BE"): "jobs_industry",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_EMP_ACTIVITY_FZ"): "jobs_construction",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_EMP_ACTIVITY_GU"): "jobs_services",
    ("DS_RP_EMPLOI_LT_COMP", "NBEMP_EMP_ACTIVITY_OQ"): "jobs_public",
    ("DS_FILOSOFI_CC", "MED_SL"): "med_income",
    ("DS_FILOSOFI_CC", "PR_MD60"): "poverty",
    ("DS_FILOSOFI_CC", "S_RET_PEN_DI"): "share_pensions",
    ("DS_FILOSOFI_CC", "S_INC_ASS_DI"): "share_patrimoine",
    ("DS_BTS_SAL_EQTP_SEX_PCS", "SALAIRE_NET_EQTP_MENSUEL_MOYENNE"): "salary",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS"): "dw",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_MAIN"): "dw_main",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_SEC_DW_OCC"): "dw_second",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_VAC"): "dw_vacant",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_MAIN_TSH_100"): "dw_owner",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_MAIN_TSH_221"): "dw_social",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_TDW_2"): "dw_flat",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_MAIN_CARS_C_GE1"): "dw_car",
    ("DS_RP_LOGEMENT_PRINC", "DWELLINGS_OCS_DW_MAIN_BUILD_END_Y_LT1919"): "dw_pre1919",
    ("DS_FLORES_A5", "UNIT_LOC"): "estab",
    ("DS_FLORES_A5", "UNIT_LOC_NUMBER_EMPL_E_GE500"): "estab_500p",
    ("DS_ETAT_CIVIL_NAIS_COMMUNES", "LVB"): "births",
    ("DS_ETAT_CIVIL_DECES_COMMUNES", "DTH"): "deaths",
    ("DS_BPE", "FACILITIES_FACILITY_TYPE_D265"): "bpe_doctor",
    ("DS_BPE", "FACILITIES_FACILITY_TYPE_D307"): "bpe_pharma",
    ("DS_BPE", "FACILITIES_FACILITY_TYPE_C301"): "bpe_lycee",
    ("DS_BPE", "FACILITIES_FACILITY_TYPE_F307"): "bpe_library",
    ("DS_BPE", "FACILITIES_FACILITY_TYPE_B207"): "bpe_bakery",
    ("DS_BPE", "FACILITIES_FACILITY_TYPE_B326"): "bpe_ev",
    ("DS_SIDE_CREA_ENT_COM", "ENT_CREA"): "biz_creations",
    ("DS_RP_NAVETTES_PRINC", "POP_TRANS_1"): "tr_none",
    ("DS_RP_NAVETTES_PRINC", "POP_TRANS_2"): "tr_walk",
    ("DS_RP_NAVETTES_PRINC", "POP_TRANS_3"): "tr_bike",
    ("DS_RP_NAVETTES_PRINC", "POP_TRANS_4"): "tr_moto",
    ("DS_RP_NAVETTES_PRINC", "POP_TRANS_5"): "tr_car",
    ("DS_RP_NAVETTES_PRINC", "POP_TRANS_6"): "tr_public",
    ("DS_RP_NAVETTES_PRINC", "POP_WORK_AREA_10"): "work_same",
    ("DS_RP_NAVETTES_PRINC", "POP_WORK_AREA_20_30"): "work_other",
    ("DS_RP_MIGRES_PRINC", "POP_AGE_Y_GE1"): "pop1p",
    ("DS_RP_MIGRES_PRINC", "POP_AGE_Y_GE1_PREV_RES_AREA_11"): "mig_same",
    ("DS_RP_MIGRES_PRINC", "POP_AGE_Y_GE1_PREV_RES_AREA_23"): "mig_otherreg",
    ("DS_RP_MIGRES_PRINC", "POP_AGE_Y_GE1_PREV_RES_AREA_24"): "mig_dom",
    ("DS_RP_MIGRES_PRINC", "POP_AGE_Y_GE1_PREV_RES_AREA_25T32"): "mig_abroad",
}
HIST = {"1968": "pop1968", "1999": "pop1999", "2012": "pop2012"}
OBJECTS = ["COM", "ARM", "AAV2020", "DEP", "REG", "FRANCE"]


def main():
    out = os.path.join(BUILD, "insee_wide.parquet")
    pf = pq.ParquetFile(os.path.join(RAW, "dossier_complet.parquet"))
    cols = ["GEO_OBJECT", "GEO", "GEO_LABEL", "TIME_PERIOD", "DS", "TAB_MEASURE", "OBS_VALUE"]
    ds_set = sorted({d for d, _ in M} | {"DS_RP_SERIE_HISTORIQUE"})
    meas = sorted({m for _, m in M} | {"POP"})
    t = pq.read_table(pf.reader if False else os.path.join(RAW, "dossier_complet.parquet"), columns=cols,
                      filters=[("GEO_OBJECT", "in", OBJECTS), ("DS", "in", ds_set), ("TAB_MEASURE", "in", meas)])
    df = t.to_pandas()
    df["OBS_VALUE"] = pd.to_numeric(df["OBS_VALUE"], errors="coerce")
    print("rows", len(df))
    labels = df.drop_duplicates(["GEO_OBJECT", "GEO"]).set_index(["GEO_OBJECT", "GEO"])["GEO_LABEL"]
    parts = []
    for (ds, m), name in M.items():
        d = df[(df.DS == ds) & (df.TAB_MEASURE == m)]
        if d.empty:
            print("missing", ds, m)
            continue
        latest = d.TIME_PERIOD.max()
        d = d[d.TIME_PERIOD == latest].set_index(["GEO_OBJECT", "GEO"])["OBS_VALUE"]
        parts.append(d[~d.index.duplicated()].rename(name))
    h = df[(df.DS == "DS_RP_SERIE_HISTORIQUE") & (df.TAB_MEASURE == "POP")]
    for y, name in HIST.items():
        d = h[h.TIME_PERIOD == y].set_index(["GEO_OBJECT", "GEO"])["OBS_VALUE"]
        parts.append(d[~d.index.duplicated()].rename(name))
    wide = pd.concat(parts, axis=1)
    wide["label"] = labels
    wide.reset_index().to_parquet(out)
    print(wide.shape)
    print(wide.loc["FRANCE"].T if "FRANCE" in wide.index.get_level_values(0) else wide.head())


if __name__ == "__main__":
    main()
